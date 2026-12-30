module Radiation
  class Fluence
    def initialize
      @segments = []
      @let_si = nil
      @beam = nil
      yield self if block_given?
    end

    def segment(flux_cm2_s:, duration_s:, state: :active)
      @segments << { flux_cm2_s: flux_cm2_s, duration_s: duration_s, state: state }
      self
    end

    def silicon(let_mev_cm2_mg_si:)
      @let_si = let_mev_cm2_mg_si
      self
    end

    def beam(value:, area_cm2:, direction: :to_flux, unit: :pa, charge: 1)
      @beam = { value: value, area_cm2: area_cm2, direction: direction, unit: unit, charge: charge }
      self
    end

    def to_h
      { segments: @segments, let_mev_cm2_mg_si: @let_si, beam: @beam }
    end
  end

  class SEE
    def initialize(confidence: 0.95)
      @confidence = confidence
      @points = []
      @tilt = nil
      @weibull = nil
      yield self if block_given?
    end

    def point(energy_mev:, fluence_cm2:, events:)
      @points << self.class.point(energy_mev: energy_mev, fluence_cm2: fluence_cm2, events: events)
      self
    end

    def tilt(let_mev_cm2_mg_si:, beam_fluence_cm2:, angle_deg: 0.0)
      @tilt = self.class.tilt(let_mev_cm2_mg_si: let_mev_cm2_mg_si,
                              beam_fluence_cm2: beam_fluence_cm2, angle_deg: angle_deg)
      self
    end

    def to_h
      sweep = self.class.sweep(@points, confidence: @confidence)
      sweep = sweep.merge(weibull: @weibull) if @weibull
      @tilt ? self.class.with_tilt(sweep, @tilt) : sweep
    end

    def weibull(sigma_sat_cm2:, e_th_mev:, w_mev:, s:)
      @weibull = { sigma_sat_cm2: sigma_sat_cm2, e_th_mev: e_th_mev, w_mev: w_mev, s: s }
      self
    end

    def fit_weibull
      @weibull = :fit
      self
    end

    def self.point(energy_mev:, fluence_cm2:, events:)
      { energy_mev: energy_mev, fluence_cm2: fluence_cm2, events: events }
    end

    def self.sweep(points, confidence: 0.95)
      { points: points, confidence: confidence }
    end

    def self.tilt(let_mev_cm2_mg_si:, beam_fluence_cm2:, angle_deg: 0.0)
      { op: :tilt, let_mev_cm2_mg_si: let_mev_cm2_mg_si,
        beam_fluence_cm2: beam_fluence_cm2, angle_deg: angle_deg }
    end

    def self.with_tilt(sweep, tilt)
      { sweep: sweep, tilt: tilt }
    end
  end
end
