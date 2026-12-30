#include <math.h>
#include <stdint.h>
#include <string.h>

#include <mruby.h>
#include <mruby/array.h>
#include <mruby/compile.h>
#include <mruby/error.h>
#include <mruby/hash.h>
#include <mruby/internal.h>
#include <mruby/numeric.h>
#include <mruby/string.h>

enum {
  MAX_SOURCE = 64 * 1024,
  MAX_SPEC = 192 * 1024,
  MAX_LOG = 8 * 1024,
  MAX_ERROR = 4 * 1024,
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
static char log_output[MAX_LOG + 1];
static char error_output[MAX_ERROR + 1];
static size_t log_len, error_len;

struct run {
  size_t length;
  size_t written;
  unsigned remaining;
  uint16_t syntax_line;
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

static int u64_string(struct run *run, mrb_value value) {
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
  return APPEND(run, "\"") && append(run, digits, len) && APPEND(run, "\"");
}

static int events(struct run *run, mrb_value value) {
  if (mrb_nil_p(value)) return APPEND(run, "{\"status\":\"unobserved\"}");
  return APPEND(run, "{\"status\":\"observed\",\"events\":") &&
         u64_string(run, value) && APPEND(run, "}");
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
  if (!mrb_hash_p(value)) return 0;
  mrb_value curve = field(mrb, value, "weibull");
  if (mrb_hash_size(mrb, value) != (mrb_nil_p(curve) ? 2 : 3)) return 0;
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
  if (!APPEND(run, "]")) return 0;
  if (mrb_symbol_p(curve) && mrb_symbol(curve) == mrb_intern_lit(mrb, "fit")) {
    if (!APPEND(run, ",\"weibull\":\"fit\"")) return 0;
  } else if (!mrb_nil_p(curve)) {
    if (!mrb_hash_p(curve) || mrb_hash_size(mrb, curve) != 4 ||
        !APPEND(run, ",\"weibull\":{\"sigma_sat_cm2\":") || !number(run, field(mrb, curve, "sigma_sat_cm2")) ||
        !APPEND(run, ",\"e_th_mev\":") || !number(run, field(mrb, curve, "e_th_mev")) ||
        !APPEND(run, ",\"w_mev\":") || !number(run, field(mrb, curve, "w_mev")) ||
        !APPEND(run, ",\"s\":") || !number(run, field(mrb, curve, "s")) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "}");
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

static int rate_number(mrb_state *mrb, struct run *run, mrb_value value, const char *key, int optional) {
  mrb_value n = field(mrb, value, key);
  return APPEND(run, ",\"") && append(run, key, strlen(key)) && APPEND(run, "\":") &&
         (optional && mrb_nil_p(n) ? APPEND(run, "null") : number(run, n));
}

static int rate_coordinate(mrb_state *mrb, struct run *run, mrb_value row, int let_axis) {
  const char *key = let_axis ? "let_mev_cm2_mg" : "energy_mev";
  const char *other = let_axis ? "energy_mev" : "let_mev_cm2_mg";
  return mrb_nil_p(field(mrb, row, other)) &&
         APPEND(run, "{\"") && append(run, key, strlen(key)) && APPEND(run, "\":") &&
         number(run, field(mrb, row, key));
}

static int write_rate_response(mrb_state *mrb, struct run *run, mrb_value response, int let_axis) {
  if (!mrb_hash_p(response)) return 0;
  mrb_value kind = field(mrb, response, "kind");
  if (!mrb_symbol_p(kind)) return 0;
  if (mrb_symbol(kind) == mrb_intern_lit(mrb, "weibull")) {
    if (!APPEND(run, "{\"kind\":\"weibull\"")) return 0;
    const char *const keys[] = {"sigma_sat_cm2", "threshold", "w", "s", "min", "max"};
    for (size_t i = 0; i < sizeof(keys) / sizeof(*keys); ++i) {
      if (!rate_number(mrb, run, response, keys[i], 0)) return 0;
    }
    return APPEND(run, "}");
  }
  if (mrb_symbol(kind) != mrb_intern_lit(mrb, "table")) return 0;
  const char *const modes[] = {"linear", "log_linear"};
  mrb_value points = field(mrb, response, "points");
  if (!mrb_array_p(points) || RARRAY_LEN(points) > 64 ||
      !APPEND(run, "{\"kind\":\"table\",\"interpolation\":") ||
      !fixed_symbol(mrb, run, field(mrb, response, "interpolation"), modes, 2) ||
      !APPEND(run, ",\"points\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(points); ++i) {
    mrb_value point = mrb_ary_ref(mrb, points, i);
    if (!mrb_hash_p(point) || (i != 0 && !APPEND(run, ",")) ||
        !rate_coordinate(mrb, run, point, let_axis) ||
        !rate_number(mrb, run, point, "sigma_cm2", 0) || !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
}

static int write_see_rate(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  const char *const axes[] = {"proton_energy_mev", "heavy_ion_let_mev_cm2_mg"};
  mrb_value axis = field(mrb, value, "axis");
  mrb_value bins = field(mrb, value, "bins");
  mrb_value poisson = field(mrb, value, "poisson");
  if (!mrb_symbol_p(axis) || !mrb_array_p(bins) || RARRAY_LEN(bins) > 64 ||
      (!mrb_true_p(poisson) && !mrb_false_p(poisson)) ||
      !APPEND(run, "{\"axis\":") || !fixed_symbol(mrb, run, axis, axes, 2) ||
      !rate_number(mrb, run, value, "mission_days", 1) ||
      !rate_number(mrb, run, value, "mission_years", 1) ||
      !APPEND(run, ",\"device_count\":") || !u64_string(run, field(mrb, value, "device_count")) ||
      !APPEND(run, ",\"poisson\":") ||
      !(mrb_true_p(poisson) ? APPEND(run, "true") : APPEND(run, "false"))) return 0;
  int let_axis = mrb_symbol(axis) == mrb_intern_cstr(mrb, axes[1]);
  if (!APPEND(run, ",\"response\":")) return 0;
  mrb_value response = field(mrb, value, "response");
  if (!(mrb_nil_p(response) ? APPEND(run, "null") : write_rate_response(mrb, run, response, let_axis)) ||
      !APPEND(run, ",\"bins\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(bins); ++i) {
    mrb_value bin = mrb_ary_ref(mrb, bins, i);
    if (!mrb_hash_p(bin) || (i != 0 && !APPEND(run, ",")) ||
        !rate_coordinate(mrb, run, bin, let_axis) ||
        !rate_number(mrb, run, bin, "bin_width", 1) ||
        !rate_number(mrb, run, bin, "flux_cm2_s", 1) ||
        !rate_number(mrb, run, bin, "fluence_cm2", 1) || !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
}

static int write_shieldose2_spectrum(mrb_state *mrb, struct run *run, mrb_value points) {
  if (!mrb_array_p(points) || RARRAY_LEN(points) > 301 || !APPEND(run, "[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(points); ++i) {
    mrb_value point = mrb_ary_ref(mrb, points, i);
    if (!mrb_hash_p(point) || (i && !APPEND(run, ",")) ||
        !APPEND(run, "{\"energy_mev\":") || !number(run, field(mrb, point, "energy_mev")) ||
        !APPEND(run, ",\"differential\":") || !number(run, field(mrb, point, "differential")) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]");
}

static int write_shieldose2(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  const char *const detectors[] = {"al", "graphite", "si", "air", "bone", "caf2", "gaas", "lif", "sio2", "tissue", "h2o"};
  const char *const geometries[] = {"semi_infinite_slab", "finite_slab", "spherical"};
  const char *const nuclear[] = {"none", "charged", "charged_and_neutrons"};
  const char *const units[] = {"g_cm2", "mm", "mils"};
  mrb_value depths = field(mrb, value, "depths");
  if (!mrb_array_p(depths) || RARRAY_LEN(depths) > 71 ||
      !APPEND(run, "{\"detector\":") || !fixed_symbol(mrb, run, field(mrb, value, "detector"), detectors, 11) ||
      !APPEND(run, ",\"geometry\":") || !fixed_symbol(mrb, run, field(mrb, value, "geometry"), geometries, 3) ||
      !APPEND(run, ",\"nuclear\":") || !fixed_symbol(mrb, run, field(mrb, value, "nuclear"), nuclear, 3) ||
      !APPEND(run, ",\"depth_unit\":") || !fixed_symbol(mrb, run, field(mrb, value, "depth_unit"), units, 3) ||
      !APPEND(run, ",\"duration_s\":") || !number(run, field(mrb, value, "duration_s")) ||
      !APPEND(run, ",\"depths\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(depths); ++i) {
    if ((i && !APPEND(run, ",")) || !number(run, mrb_ary_ref(mrb, depths, i))) return 0;
  }
  return APPEND(run, "],\"solar_protons\":") && write_shieldose2_spectrum(mrb, run, field(mrb, value, "solar_protons"))
    && APPEND(run, ",\"trapped_protons\":") && write_shieldose2_spectrum(mrb, run, field(mrb, value, "trapped_protons"))
    && APPEND(run, ",\"electrons\":") && write_shieldose2_spectrum(mrb, run, field(mrb, value, "electrons"))
    && APPEND(run, "}");
}

static int write_ae8_ap8(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  const char *const models[] = {"ae8_min", "ae8_max", "ap8_min", "ap8_max"};
  mrb_value energies = field(mrb, value, "energies_mev");
  if (!mrb_array_p(energies) || RARRAY_LEN(energies) > 64 ||
      !APPEND(run, "{\"model\":") ||
      !fixed_symbol(mrb, run, field(mrb, value, "model"), models, 4) ||
      !APPEND(run, ",\"l_shell\":") || !number(run, field(mrb, value, "l_shell")) ||
      !APPEND(run, ",\"b_b0\":") || !number(run, field(mrb, value, "b_b0")) ||
      !APPEND(run, ",\"energies_mev\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(energies); ++i) {
    if ((i != 0 && !APPEND(run, ",")) || !number(run, mrb_ary_ref(mrb, energies, i))) return 0;
  }
  return APPEND(run, "]}");
}

static int write_igrf(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  mrb_value points = field(mrb, value, "points");
  const char *const coordinates[] = {"geodetic", "geocentric"};
  if (!mrb_array_p(points) || RARRAY_LEN(points) > 64 ||
      !APPEND(run, "{\"year\":") || !number(run, field(mrb, value, "year")) ||
      !APPEND(run, ",\"points\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(points); ++i) {
    mrb_value p = mrb_ary_ref(mrb, points, i);
    if (!mrb_hash_p(p) || (i && !APPEND(run, ",")) ||
        !APPEND(run, "{\"coordinates\":") ||
        !fixed_symbol(mrb, run, field(mrb, p, "coordinates"), coordinates, 2) ||
        !APPEND(run, ",\"lat_deg\":") || !number(run, field(mrb, p, "lat_deg")) ||
        !APPEND(run, ",\"lon_deg\":") || !number(run, field(mrb, p, "lon_deg")) ||
        !APPEND(run, ",\"alt_km\":") || !number(run, field(mrb, p, "alt_km")) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
}

static int write_star(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value)) return 0;
  const char *const particles[] = {"electron", "proton", "alpha"};
  const char *const materials[] = {"al", "si", "water"};
  mrb_value energies = field(mrb, value, "energies_mev");
  if (!mrb_array_p(energies) || RARRAY_LEN(energies) > 64 ||
      !APPEND(run, "{\"particle\":") ||
      !fixed_symbol(mrb, run, field(mrb, value, "particle"), particles, 3) ||
      !APPEND(run, ",\"material\":") ||
      !fixed_symbol(mrb, run, field(mrb, value, "material"), materials, 3) ||
      !APPEND(run, ",\"energies_mev\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(energies); ++i) {
    if ((i != 0 && !APPEND(run, ",")) || !number(run, mrb_ary_ref(mrb, energies, i))) return 0;
  }
  if (!APPEND(run, "],\"degrader\":")) return 0;
  mrb_value degrader = field(mrb, value, "degrader");
  if (mrb_nil_p(degrader)) return APPEND(run, "null}");
  if (!mrb_hash_p(degrader)) return 0;
  mrb_value thickness = field(mrb, degrader, "thickness_mm");
  return mrb_nil_p(thickness)
    ? APPEND(run, "{\"areal_density_g_cm2\":") &&
      number(run, field(mrb, degrader, "areal_density_g_cm2")) && APPEND(run, "}}")
    : mrb_nil_p(field(mrb, degrader, "areal_density_g_cm2")) &&
      APPEND(run, "{\"thickness_mm\":") && number(run, thickness) && APPEND(run, "}}");
}

static int write_fluence(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 3) return 0;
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

static int write_ddd(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 3) return 0;
  const char *const materials[] = {"si", "ga_as", "in_ga_p", "ge", "si_o2", "al"};
  const char *const particles[] = {"electron", "neutron", "proton"};
  mrb_value reference = field(mrb, value, "reference");
  mrb_value bins = field(mrb, value, "bins");
  if (!mrb_hash_p(reference) || mrb_hash_size(mrb, reference) != 4 ||
      !mrb_array_p(bins) || RARRAY_LEN(bins) > 64 ||
      !APPEND(run, "{\"material\":") ||
      !fixed_symbol(mrb, run, field(mrb, value, "material"), materials, 6) ||
      !APPEND(run, ",\"reference\":{\"material\":") ||
      !fixed_symbol(mrb, run, field(mrb, reference, "material"), materials, 6) ||
      !APPEND(run, ",\"particle\":") ||
      !fixed_symbol(mrb, run, field(mrb, reference, "particle"), particles, 3) ||
      !APPEND(run, ",\"energy_mev\":") || !number(run, field(mrb, reference, "energy_mev")) ||
      !APPEND(run, ",\"niel_mev_cm2_g\":") || !number(run, field(mrb, reference, "niel_mev_cm2_g")) ||
      !APPEND(run, "},\"bins\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(bins); ++i) {
    mrb_value bin = mrb_ary_ref(mrb, bins, i);
    if (!mrb_hash_p(bin) || mrb_hash_size(mrb, bin) != 4 ||
        (i != 0 && !APPEND(run, ",")) ||
        !APPEND(run, "{\"particle\":") ||
        !fixed_symbol(mrb, run, field(mrb, bin, "particle"), particles, 3) ||
        !APPEND(run, ",\"energy_mev\":") || !number(run, field(mrb, bin, "energy_mev")) ||
        !APPEND(run, ",\"fluence_cm2\":") || !number(run, field(mrb, bin, "fluence_cm2")) ||
        !APPEND(run, ",\"niel_mev_cm2_g\":") || !number(run, field(mrb, bin, "niel_mev_cm2_g")) ||
        !APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
}

static int shielding_depth(mrb_state *mrb, struct run *run, mrb_value depth) {
  if (!mrb_hash_p(depth) || mrb_hash_size(mrb, depth) != 2) return 0;
  mrb_value mm = field(mrb, depth, "al_mm"), areal = field(mrb, depth, "areal_g_cm2");
  if (mrb_nil_p(mm) == mrb_nil_p(areal)) return 0;
  return (mrb_nil_p(mm) ? APPEND(run, "{\"areal_g_cm2\":") && number(run, areal)
                       : APPEND(run, "{\"al_mm\":") && number(run, mm)) && APPEND(run, "}");
}

static int shielding_name(struct run *run, mrb_value name) {
  if (!mrb_string_p(name) || RSTRING_LEN(name) > 80 || !APPEND(run, "\"")) return 0;
  const char *s = RSTRING_PTR(name);
  for (mrb_int i = 0; i < RSTRING_LEN(name); ++i) {
    if ((unsigned char)s[i] < 32) return 0;
    if ((s[i] == '"' || s[i] == '\\') && !APPEND(run, "\\")) return 0;
    if (!append(run, s + i, 1)) return 0;
  }
  return APPEND(run, "\"");
}

static int write_shielding(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 7) return 0;
  const char *const materials[] = {"si", "si_o2", "al"};
  const char *const units[] = {"gy", "rad", "krad"};
  const char *const axes[] = {"al_mm", "areal_g_cm2"};
  mrb_value density = field(mrb, value, "density_g_cm3");
  mrb_value curves = field(mrb, value, "curves"), queries = field(mrb, value, "queries");
  if (!mrb_array_p(curves) || RARRAY_LEN(curves) > 4 ||
      !mrb_array_p(queries) || RARRAY_LEN(queries) > 16 ||
      !APPEND(run, "{\"material\":") || !fixed_symbol(mrb, run, field(mrb, value, "material"), materials, 3) ||
      !APPEND(run, ",\"unit\":") || !fixed_symbol(mrb, run, field(mrb, value, "unit"), units, 3) ||
      !APPEND(run, ",\"axis\":") || !fixed_symbol(mrb, run, field(mrb, value, "axis"), axes, 2) ||
      !APPEND(run, ",\"density_g_cm3\":") || !(mrb_nil_p(density) ? APPEND(run, "null") : number(run, density)) ||
      !APPEND(run, ",\"curves\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(curves); ++i) {
    mrb_value curve = mrb_ary_ref(mrb, curves, i);
    if (!mrb_hash_p(curve) || mrb_hash_size(mrb, curve) != 2) return 0;
    mrb_value points = field(mrb, curve, "points");
    if (!mrb_array_p(points) || RARRAY_LEN(points) > 32 || (i && !APPEND(run, ",")) ||
        !APPEND(run, "{\"name\":") || !shielding_name(run, field(mrb, curve, "name")) ||
        !APPEND(run, ",\"points\":[")) return 0;
    for (mrb_int j = 0; j < RARRAY_LEN(points); ++j) {
      mrb_value point = mrb_ary_ref(mrb, points, j);
      if (!mrb_hash_p(point) || mrb_hash_size(mrb, point) != 2 || (j && !APPEND(run, ",")) ||
          !APPEND(run, "{\"depth\":") || !shielding_depth(mrb, run, field(mrb, point, "depth")) ||
          !APPEND(run, ",\"dose\":") || !number(run, field(mrb, point, "dose")) || !APPEND(run, "}")) return 0;
    }
    if (!APPEND(run, "]}")) return 0;
  }
  if (!APPEND(run, "],\"queries\":[")) return 0;
  for (mrb_int i = 0; i < RARRAY_LEN(queries); ++i) {
    if ((i && !APPEND(run, ",")) || !shielding_depth(mrb, run, mrb_ary_ref(mrb, queries, i))) return 0;
  }
  mrb_value target = field(mrb, value, "target");
  if (!APPEND(run, "],\"target\":")) return 0;
  if (mrb_nil_p(target)) return APPEND(run, "null}");
  return mrb_hash_p(target) && mrb_hash_size(mrb, target) == 2 &&
         APPEND(run, "{\"dose\":") && number(run, field(mrb, target, "dose")) &&
         APPEND(run, ",\"rdm\":") && number(run, field(mrb, target, "rdm")) && APPEND(run, "}}");
}

static int write_tid(mrb_state *mrb, struct run *run, mrb_value value) {
  if (!mrb_hash_p(value) || mrb_hash_size(mrb, value) != 1) return 0;
  mrb_value conditions = field(mrb, value, "conditions");
  if (!mrb_array_p(conditions) || RARRAY_LEN(conditions) > 32 ||
      !APPEND(run, "{\"conditions\":[")) return 0;
  const char *const materials[] = {"si", "si_o2", "al"};
  const char *const units[] = {"gy", "rad", "krad"};
  for (mrb_int i = 0; i < RARRAY_LEN(conditions); ++i) {
    mrb_value row = mrb_ary_ref(mrb, conditions, i);
    if (!mrb_hash_p(row) || (i != 0 && !APPEND(run, ","))) return 0;
    mrb_value op = field(mrb, row, "op");
    if (!mrb_symbol_p(op)) return 0;
    if (mrb_symbol(op) == mrb_intern_lit(mrb, "dose")) {
      if (mrb_hash_size(mrb, row) != 5 ||
          !APPEND(run, "{\"op\":\"dose\"") ||
          !APPEND(run, ",\"material\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "material"), materials, 3) ||
          !APPEND(run, ",\"value\":") ||
          !number(run, field(mrb, row, "value")) ||
          !APPEND(run, ",\"from\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "from"), units, 3) ||
          !APPEND(run, ",\"to\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "to"), units, 3)) return 0;
    } else if (mrb_symbol(op) == mrb_intern_lit(mrb, "areal_density")) {
      if (mrb_hash_size(mrb, row) != 4 ||
          !APPEND(run, "{\"op\":\"areal_density\"") ||
          !APPEND(run, ",\"density_g_cm3\":") ||
          !number(run, field(mrb, row, "density_g_cm3")) ||
          !APPEND(run, ",\"thickness_mm\":") ||
          !(mrb_nil_p(field(mrb, row, "thickness_mm")) ? APPEND(run, "null") : number(run, field(mrb, row, "thickness_mm"))) ||
          !APPEND(run, ",\"areal_g_cm2\":") ||
          !(mrb_nil_p(field(mrb, row, "areal_g_cm2")) ? APPEND(run, "null") : number(run, field(mrb, row, "areal_g_cm2")))) return 0;
    } else if (mrb_symbol(op) == mrb_intern_lit(mrb, "ionizing_estimate")) {
      if (mrb_hash_size(mrb, row) != 4 ||
          !APPEND(run, "{\"op\":\"ionizing_estimate\"") ||
          !APPEND(run, ",\"material\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "material"), materials, 3) ||
          !APPEND(run, ",\"let_mev_cm2_mg\":") ||
          !number(run, field(mrb, row, "let_mev_cm2_mg")) ||
          !APPEND(run, ",\"fluence_cm2\":") ||
          !number(run, field(mrb, row, "fluence_cm2"))) return 0;
    } else if (mrb_symbol(op) == mrb_intern_lit(mrb, "margin")) {
      if (mrb_hash_size(mrb, row) != 12 ||
          !APPEND(run, "{\"op\":\"margin\"") ||
          !APPEND(run, ",\"material\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "material"), materials, 3) ||
          !APPEND(run, ",\"shielding_mm\":") ||
          !(mrb_nil_p(field(mrb, row, "shielding_mm")) ? APPEND(run, "null") : number(run, field(mrb, row, "shielding_mm"))) ||
          !APPEND(run, ",\"design_dose\":") ||
          !number(run, field(mrb, row, "design_dose")) ||
          !APPEND(run, ",\"design_unit\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "design_unit"), units, 3) ||
          !APPEND(run, ",\"output_unit\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "output_unit"), units, 3) ||
          !APPEND(run, ",\"rdm\":") ||
          !number(run, field(mrb, row, "rdm")) ||
          !APPEND(run, ",\"eldrs_factor\":") ||
          !number(run, field(mrb, row, "eldrs_factor")) ||
          !APPEND(run, ",\"lot_factor\":") ||
          !number(run, field(mrb, row, "lot_factor")) ||
          !APPEND(run, ",\"tested_dose\":") ||
          !(mrb_nil_p(field(mrb, row, "tested_dose")) ? APPEND(run, "null") : number(run, field(mrb, row, "tested_dose"))) ||
          !APPEND(run, ",\"tested_unit\":") ||
          !fixed_symbol(mrb, run, field(mrb, row, "tested_unit"), units, 3) ||
          !APPEND(run, ",\"tested_material\":") ||
          !(mrb_nil_p(field(mrb, row, "tested_material")) ? APPEND(run, "null") : fixed_symbol(mrb, run, field(mrb, row, "tested_material"), materials, 3))) return 0;
    } else return 0;
    if (!APPEND(run, "}")) return 0;
  }
  return APPEND(run, "]}");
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

static void capture(char *buffer, size_t *used, size_t cap, const char *bytes, size_t len) {
  const size_t left = cap - (*used < cap ? *used : cap);
  size_t count = len < left ? len : left;
  if (count) memcpy(buffer + *used, bytes, count);
  *used += count;
  if (len > count) *used = cap + 1;
}

static mrb_value log_values(mrb_state *mrb, int newline, int inspect) {
  const mrb_value *argv;
  mrb_int argc;
  mrb_get_args(mrb, "*", &argv, &argc);
  if (!argc && newline && !inspect) capture(log_output, &log_len, MAX_LOG, "\n", 1);
  for (mrb_int i = 0; i < argc && log_len <= MAX_LOG; ++i) {
    int arena = mrb_gc_arena_save(mrb);
    mrb_value str = inspect ? mrb_inspect(mrb, argv[i]) : mrb_obj_as_string(mrb, argv[i]);
    size_t len = (size_t)RSTRING_LEN(str);
    const char *ptr = RSTRING_PTR(str);
    capture(log_output, &log_len, MAX_LOG, ptr, len);
    if (newline && (!len || ptr[len - 1] != '\n')) capture(log_output, &log_len, MAX_LOG, "\n", 1);
    mrb_gc_arena_restore(mrb, arena);
  }
  if (!inspect || !argc) return mrb_nil_value();
  return argc == 1 ? argv[0] : mrb_ary_new_from_values(mrb, argc, argv);
}

static mrb_value log_print(mrb_state *mrb, mrb_value self) {
  (void)self;
  return log_values(mrb, 0, 0);
}

static mrb_value log_puts(mrb_state *mrb, mrb_value self) {
  (void)self;
  return log_values(mrb, 1, 0);
}

static mrb_value log_p(mrb_state *mrb, mrb_value self) {
  (void)self;
  return log_values(mrb, 1, 1);
}

static void capture_error_string(mrb_value str) {
  if (mrb_string_p(str))
    capture(error_output, &error_len, MAX_ERROR, RSTRING_PTR(str), (size_t)RSTRING_LEN(str));
}

static mrb_value capture_exception(mrb_state *mrb, void *data) {
  const struct run *run = mrb->ud;
  mrb_value value = *(mrb_value *)data;
  const char *name = mrb_obj_classname(mrb, value);
  capture(error_output, &error_len, MAX_ERROR, name, strlen(name));
  capture(error_output, &error_len, MAX_ERROR, ": ", 2);
  if (run->syntax_line != 0) {
    capture_error_string(mrb_format(mrb, "%s:%d: ", run->context->filename, (int)run->syntax_line));
  }
  capture_error_string(mrb_exc_mesg_get(mrb, mrb_exc_ptr(value)));
  mrb_value frames = mrb_exc_backtrace(mrb, value);
  for (mrb_int i = 0; mrb_array_p(frames) && i < RARRAY_LEN(frames) && i < 12; ++i) {
    capture(error_output, &error_len, MAX_ERROR, "\n", 1);
    capture_error_string(mrb_ary_ref(mrb, frames, i));
  }
  return mrb_nil_value();
}

static mrb_value run_source(mrb_state *mrb, void *data) {
  struct run *run = data;
  mrb_define_module_function(mrb, mrb->kernel_module, "p", log_p, MRB_ARGS_ANY());
  mrb_define_module_function(mrb, mrb->kernel_module, "print", log_print, MRB_ARGS_ANY());
  mrb_define_module_function(mrb, mrb->kernel_module, "puts", log_puts, MRB_ARGS_ANY());
  run->context = mrb_ccontext_new(mrb);
  run->context->capture_errors = TRUE;
  (void)mrb_load_nstring_cxt(mrb, dsl, sizeof(dsl), run->context);
  if (mrb->exc) return mrb_nil_value();
  struct RClass *radiation = mrb_module_get(mrb, "Radiation");
  struct RClass *see = mrb_class_get_under(mrb, radiation, "SEE");
  struct RClass *fluence = mrb_class_get_under(mrb, radiation, "Fluence");
  struct RClass *tid = mrb_class_get_under(mrb, radiation, "TID");
  struct RClass *ddd = mrb_class_get_under(mrb, radiation, "DDD");
  struct RClass *shielding = mrb_class_get_under(mrb, radiation, "Shielding");
  struct RClass *see_rate = mrb_class_get_under(mrb, radiation, "SEERate");
  struct RClass *star = mrb_class_get_under(mrb, radiation, "STAR");
  struct RClass *igrf = mrb_class_get_under(mrb, radiation, "IGRF");
  struct RClass *belt = mrb_class_get_under(mrb, radiation, "AE8AP8");
  struct RClass *shieldose2 = mrb_class_get_under(mrb, radiation, "SHIELDOSE2");
  mrb_ccontext_free(mrb, run->context);
  run->context = NULL;

  run->status = RUBY_ERROR;
  run->context = mrb_ccontext_new(mrb);
  run->context->capture_errors = TRUE;
  mrb_ccontext_filename(mrb, run->context, "input.rb");
  mrb->code_fetch_hook = tick;
  struct mrb_parser_state *parser = mrb_parse_nstring(mrb, source, run->length, run->context);
  if (parser && parser->nerr) run->syntax_line = parser->error_buffer[0].lineno;
  mrb_value value = mrb_load_exec(mrb, parser, run->context);
  int fluence_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, fluence);
  int tid_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, tid);
  int ddd_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, ddd);
  int shielding_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, shielding);
  int rate_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, see_rate);
  int star_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, star);
  int igrf_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, igrf);
  int belt_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, belt);
  int shieldose2_result = !mrb->exc && mrb_obj_is_kind_of(mrb, value, shieldose2);
  if (!mrb->exc && (shieldose2_result || belt_result || igrf_result || star_result || rate_result || shielding_result || ddd_result || tid_result || fluence_result || mrb_obj_is_kind_of(mrb, value, see))) {
    value = mrb_funcall(mrb, value, "to_h", 0);
  }
  mrb->code_fetch_hook = NULL;
  if (run->status != BUDGET_EXCEEDED && !mrb->exc) {
    int valid = shieldose2_result ? write_shieldose2(mrb, run, value) : belt_result ? write_ae8_ap8(mrb, run, value)
      : igrf_result ? write_igrf(mrb, run, value) : star_result ? write_star(mrb, run, value)
      : rate_result ? write_see_rate(mrb, run, value) : shielding_result ? write_shielding(mrb, run, value)
      : ddd_result ? write_ddd(mrb, run, value) : tid_result ? write_tid(mrb, run, value)
      : fluence_result ? write_fluence(mrb, run, value) : write_spec(mrb, run, value);
    run->status = valid ? OK : INVALID_RESULT;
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
  log_len = error_len = 0;
  if (len == 0 || len > sizeof(source) || memchr(source, '\0', len)) return INVALID_SOURCE;

  mrb_state *mrb = mrb_open();
  if (!mrb) return VM_ERROR;
  struct RClass *syntax = mrb_exc_get(mrb, "SyntaxError");
  struct run run = {.length = len, .remaining = MAX_OPCODES, .status = VM_ERROR};
  mrb->ud = &run;
  mrb_bool raised;
  mrb_value value = mrb_protect_error(mrb, run_source, &run, &raised);
  mrb->code_fetch_hook = NULL;
  if (run.status == RUBY_ERROR || run.status == BUDGET_EXCEEDED) {
    if (!raised && mrb->exc) value = mrb_obj_value(mrb->exc);
    if ((raised || mrb->exc) && mrb_type(value) == MRB_TT_EXCEPTION) {
      if (run.status == RUBY_ERROR && mrb_obj_is_kind_of(mrb, value, syntax)) run.status = SYNTAX_ERROR;
      mrb_gc_protect(mrb, value);
      mrb->exc = NULL;
      (void)mrb_protect_error(mrb, capture_exception, &value, &raised);
    }
  }
  if (run.context) mrb_ccontext_free(mrb, run.context);
  mrb_close(mrb);
  if (run.status == OK) output_len = run.written;
  return run.status;
}

const char *rad_log(void) { return log_output; }
size_t rad_log_len(void) { return log_len; }
const char *rad_error(void) { return error_output; }
size_t rad_error_len(void) { return error_len; }
