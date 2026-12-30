#include <math.h>
#include <stdint.h>
#include <string.h>

#include <mruby.h>
#include <mruby/array.h>
#include <mruby/compile.h>
#include <mruby/error.h>
#include <mruby/hash.h>
#include <mruby/numeric.h>
#include <mruby/string.h>

enum {
  MAX_SOURCE = 64 * 1024,
  MAX_SPEC = 192 * 1024,
  MAX_POINTS = 1024,
  MAX_OPCODES = 1000000
};

enum status {
  OK, INVALID_SOURCE, SYNTAX_ERROR, RUBY_ERROR, INVALID_RESULT, VM_ERROR, BUDGET_EXCEEDED
};

static const char dsl[] = {
#include "radiation.inc"
};

static char source[MAX_SOURCE];
static char output[MAX_SPEC];
static size_t output_len;

struct run {
  size_t length;
  size_t written;
  unsigned remaining;
  mrb_ccontext *context;
  enum status status;
};

static int append(struct run *run, const char *bytes, size_t len) {
  if (len > sizeof(output) - run->written) return 0;
  memcpy(output + run->written, bytes, len);
  run->written += len;
  return 1;
}

#define APPEND(run, literal) append(run, literal, sizeof(literal) - 1)

static mrb_value field(mrb_state *mrb, mrb_value hash, const char *name) {
  return mrb_hash_get(mrb, hash, mrb_symbol_value(mrb_intern_cstr(mrb, name)));
}

static int number(struct run *run, mrb_value value) {
  _Static_assert(sizeof(mrb_float) == sizeof(double), "binary64 required");
  double n;
  if (mrb_float_p(value)) n = mrb_float(value);
  else if (mrb_integer_p(value)) n = (double)mrb_integer(value);
  else return 0;
  if (!isfinite(n)) return 0;
  char buf[32];
  int len = mrb_format_float(n, buf, sizeof(buf), 'g', -2, '\0');
  return len > 0 && (size_t)len < sizeof(buf) && append(run, buf, (size_t)len);
}

static int events(struct run *run, mrb_value value) {
  if (mrb_nil_p(value)) return APPEND(run, "{\"status\":\"unobserved\"}");
  char buf[20];
  const char *digits;
  size_t len;
  if (mrb_integer_p(value) && mrb_integer(value) >= 0) {
    uint64_t count = (uint64_t)mrb_integer(value);
    len = sizeof(buf);
    do {
      buf[--len] = '0' + count % 10;
      count /= 10;
    } while (count != 0);
    digits = &buf[len];
    len = sizeof(buf) - len;
  } else if (mrb_string_p(value)) {
    digits = RSTRING_PTR(value);
    len = RSTRING_LEN(value);
    if (len == 0 || len > sizeof(buf)) return 0;
    for (size_t i = 0; i < len; ++i) {
      if (digits[i] < '0' || digits[i] > '9') return 0;
    }
    if (len == sizeof(buf) && memcmp(digits, "18446744073709551615", len) > 0) return 0;
  } else {
    return 0;
  }
  return APPEND(run, "{\"status\":\"observed\",\"events\":\"") &&
         append(run, digits, len) && APPEND(run, "\"}");
}

static int write_tilt(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 4) return 0;
  mrb_value op = field(mrb, value, "op");
  return mrb_symbol_p(op) && mrb_symbol(op) == mrb_intern_lit(mrb, "tilt") &&
           APPEND(run, "{\"op\":\"tilt\",\"let_mev_cm2_mg_si\":") &&
           number(run, field(mrb, value, "let_mev_cm2_mg_si")) &&
           APPEND(run, ",\"beam_fluence_cm2\":") && number(run, field(mrb, value, "beam_fluence_cm2")) &&
           APPEND(run, ",\"angle_deg\":") && number(run, field(mrb, value, "angle_deg")) &&
           APPEND(run, "}");
}

static int write_sweep(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 2) return 0;
  mrb_value points = field(mrb, value, "points");
  if (!mrb_array_p(points) || RARRAY_LEN(points) > MAX_POINTS) return 0;
  if (!APPEND(run, "{\"confidence\":") ||
      !number(run, field(mrb, value, "confidence")) || !APPEND(run, ",\"points\":[")) return 0;

  mrb_value events_key = mrb_symbol_value(mrb_intern_lit(mrb, "events"));
  for (mrb_int i = 0; i < RARRAY_LEN(points); ++i) {
    mrb_value row = mrb_ary_entry(points, i);
    if (!mrb_hash_p(row) || mrb_hash_size(mrb, row) != 3 || !mrb_hash_key_p(mrb, row, events_key)) return 0;
    if ((i > 0 && !APPEND(run, ",")) ||
        !APPEND(run, "{\"energy_mev\":") || !number(run, field(mrb, row, "energy_mev")) ||
        !APPEND(run, ",\"fluence_cm2\":") || !number(run, field(mrb, row, "fluence_cm2")) ||
        !APPEND(run, ",\"observation\":") || !events(run, mrb_hash_get(mrb, row, events_key)) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
}

static int write_spec(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  if (mrb_hash_size(mrb, value) == 4) return write_tilt(mrb, run, value);
  mrb_value sweep = field(mrb, value, "sweep");
  if (mrb_nil_p(sweep)) return write_sweep(mrb, run, value);
  return mrb_hash_size(mrb, value) == 2 &&
         APPEND(run, "{\"sweep\":") && write_sweep(mrb, run, sweep) &&
         APPEND(run, ",\"tilt\":") && write_tilt(mrb, run, field(mrb, value, "tilt")) &&
         APPEND(run, "}");
}

static int fixed_symbol(mrb_state *mrb, struct run *run, mrb_value value, const char *const *allowed, size_t len) {
  if (!mrb_symbol_p(value)) return 0;
  for (size_t i = 0; i < len; ++i) {
    if (mrb_symbol(value) == mrb_intern_cstr(mrb, allowed[i])) {
      return APPEND(run, "\"") && append(run, allowed[i], strlen(allowed[i])) && APPEND(run, "\"");
    }
  }
  return 0;
}

static int write_fluence(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 4) return 0;
  mrb_value segments = field(mrb, value, "segments");
  if (!mrb_array_p(segments) || RARRAY_LEN(segments) > MAX_POINTS || !APPEND(run, "{\"segments\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(segments); ++i) {
    mrb_value row = mrb_ary_entry(segments, i);
    if (!mrb_hash_p(row) || mrb_hash_size(mrb, row) != 3) return 0;
    mrb_value state = field(mrb, row, "state");
    if (!mrb_symbol_p(state)) return 0;
    mrb_sym sym = mrb_symbol(state);
    const char *name = sym == mrb_intern_lit(mrb, "active") ? "active" :
      sym == mrb_intern_lit(mrb, "dead_time") ? "dead_time" :
      sym == mrb_intern_lit(mrb, "off") ? "off" : NULL;
    if (!name || (i > 0 && !APPEND(run, ",")) ||
        !APPEND(run, "{\"flux_cm2_s\":") || !number(run, field(mrb, row, "flux_cm2_s")) ||
        !APPEND(run, ",\"duration_s\":") || !number(run, field(mrb, row, "duration_s")) ||
        !APPEND(run, ",\"state\":\"") || !append(run, name, strlen(name)) || !APPEND(run, "\"}")) return 0;
  }
  if (!APPEND(run, "]")) return 0;
  mrb_value target = field(mrb, value, "target");
  if (!mrb_nil_p(target) && (!mrb_hash_p(target) || mrb_hash_size(mrb, target) != 2 ||
      !APPEND(run, ",\"target\":{\"fluence_cm2\":") || !number(run, field(mrb, target, "fluence_cm2")) ||
      !APPEND(run, ",\"flux_cm2_s\":") || !number(run, field(mrb, target, "flux_cm2_s")) || !APPEND(run, "}"))) return 0;
  mrb_value let_si = field(mrb, value, "let_mev_cm2_mg_si");
  if (!mrb_nil_p(let_si) &&
      (!APPEND(run, ",\"let_mev_cm2_mg_si\":") || !number(run, let_si))) return 0;
  mrb_value beam = field(mrb, value, "beam");
  if (!mrb_nil_p(beam)) {
    if (!mrb_hash_p(beam) || mrb_hash_size(mrb, beam) != 5) return 0;
    mrb_value charge = field(mrb, beam, "charge");
    const char *const units[] = {"a", "ua", "na", "pa"};
    const char *const directions[] = {"to_flux", "to_current"};
    if (!mrb_integer_p(charge) || mrb_integer(charge) <= 0 || mrb_integer(charge) > UINT32_MAX ||
        !APPEND(run, ",\"beam\":{\"value\":") || !number(run, field(mrb, beam, "value")) ||
        !APPEND(run, ",\"area_cm2\":") || !number(run, field(mrb, beam, "area_cm2")) ||
        !APPEND(run, ",\"charge\":") || !number(run, charge) ||
        !APPEND(run, ",\"unit\":") || !fixed_symbol(mrb, run, field(mrb, beam, "unit"), units, 4) ||
        !APPEND(run, ",\"direction\":") || !fixed_symbol(mrb, run, field(mrb, beam, "direction"), directions, 2) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "}");
}

static void tick(mrb_state *mrb, const struct mrb_irep *irep, const mrb_code *pc, mrb_value *regs) {
  (void)irep;
  (void)pc;
  (void)regs;
  struct run *run = mrb->ud;
  if (run->remaining == 0) {
    run->status = BUDGET_EXCEEDED;
    mrb_raise(mrb, E_RUNTIME_ERROR, "instruction budget");
  }
  --run->remaining;
}

static mrb_value run_source(mrb_state *mrb, void *data) {
  struct run *run = data;
  mrb_undef_method(mrb, mrb->kernel_module, "p");
  mrb_undef_method(mrb, mrb->kernel_module, "print");
  mrb_undef_class_method(mrb, mrb->kernel_module, "p");
  mrb_undef_class_method(mrb, mrb->kernel_module, "print");
  run->context = mrb_ccontext_new(mrb);
  run->context->capture_errors = TRUE;
  (void)mrb_load_nstring_cxt(mrb, dsl, sizeof(dsl), run->context);
  if (mrb->exc) return mrb_nil_value();
  struct RClass *radiation = mrb_module_get(mrb, "Radiation");
  struct RClass *see = mrb_class_get_under(mrb, radiation, "SEE");
  struct RClass *fluence = mrb_class_get_under(mrb, radiation, "Fluence");
  mrb_ccontext_free(mrb, run->context);
  run->context = NULL;

  run->status = RUBY_ERROR;
  run->context = mrb_ccontext_new(mrb);
  run->context->capture_errors = TRUE;
  mrb->code_fetch_hook = tick;
  mrb_value value = mrb_load_nstring_cxt(mrb, source, run->length, run->context);
  int fluence_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, fluence);
  if (!mrb->exc && (fluence_result || mrb_obj_is_kind_of(mrb, value, see))) {
    value = mrb_funcall(mrb, value, "to_h", 0);
  }
  mrb->code_fetch_hook = NULL;
  if (run->status != BUDGET_EXCEEDED && !mrb->exc) {
    run->status = (fluence_result ? write_fluence(mrb, run, value) : write_spec(mrb, run, value)) ? OK : INVALID_RESULT;
  }
  return value;
}

char *rad_input(void) {
  return source;
}

const char *rad_output(void) {
  return output;
}

size_t rad_output_len(void) {
  return output_len;
}

int rad_run(size_t len) {
  output_len = 0;
  if (len == 0 || len > sizeof(source) || memchr(source, '\0', len)) return INVALID_SOURCE;

  mrb_state *mrb = mrb_open();
  if (!mrb) return VM_ERROR;
  struct RClass *syntax = mrb_exc_get(mrb, "SyntaxError");
  struct run run = {.length = len, .remaining = MAX_OPCODES, .status = VM_ERROR};
  mrb->ud = &run;
  mrb_bool raised;
  mrb_value value = mrb_protect_error(mrb, run_source, &run, &raised);
  mrb->code_fetch_hook = NULL;
  if (run.status == RUBY_ERROR) {
    if (!raised && mrb->exc) value = mrb_obj_value(mrb->exc);
    if ((raised || mrb->exc) && mrb_obj_is_kind_of(mrb, value, syntax)) run.status = SYNTAX_ERROR;
  }
  if (run.context) mrb_ccontext_free(mrb, run.context);
  mrb_close(mrb);
  if (run.status == OK) output_len = run.written;
  return run.status;
}
