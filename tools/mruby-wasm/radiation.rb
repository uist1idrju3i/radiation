module Radiation
  class SEE
    def initialize(confidence: 0.95)
      @confidence = confidence
      @points = []
      @tilt = nil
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
      @tilt ? self.class.with_tilt(sweep, @tilt) : sweep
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
