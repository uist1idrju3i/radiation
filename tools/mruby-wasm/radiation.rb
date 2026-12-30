module Radiation
  class SHIELDOSE2
    def initialize(detector: :si, geometry: :spherical, nuclear: :none, depth_unit: :g_cm2, duration_s: 1)
      @detector = detector
      @geometry = geometry
      @nuclear = nuclear
      @depth_unit = depth_unit
      @duration_s = duration_s
      @depths = []
      @solar_protons = []
      @trapped_protons = []
      @electrons = []
      yield self if block_given?
    end

    def depth(value)
      @depths << value
      self
    end

    def solar_proton(energy_mev:, differential:)
      @solar_protons << { energy_mev: energy_mev, differential: differential }
      self
    end

    def trapped_proton(energy_mev:, differential:)
      @trapped_protons << { energy_mev: energy_mev, differential: differential }
      self
    end

    def electron(energy_mev:, differential:)
      @electrons << { energy_mev: energy_mev, differential: differential }
      self
    end

    def to_h
      { detector: @detector, geometry: @geometry, nuclear: @nuclear, depth_unit: @depth_unit,
        duration_s: @duration_s, depths: @depths, solar_protons: @solar_protons,
        trapped_protons: @trapped_protons, electrons: @electrons }
    end
  end

  class AE8AP8
    def initialize(model:, l_shell:, b_b0:)
      @model = model
      @l_shell = l_shell
      @b_b0 = b_b0
      @energies_mev = []
      yield self if block_given?
    end

    def energy(mev)
      @energies_mev << mev
      self
    end

    def to_h
      { model: @model, l_shell: @l_shell, b_b0: @b_b0, energies_mev: @energies_mev }
    end
  end

  class IGRF
    def initialize(year:)
      @year = year
      @points = []
      yield self if block_given?
    end

    def point(lat_deg:, lon_deg:, alt_km:, coordinates: :geodetic)
      @points << { lat_deg: lat_deg, lon_deg: lon_deg, alt_km: alt_km, coordinates: coordinates }
      self
    end

    def to_h
      { year: @year, points: @points }
    end
  end

  class STAR
    def initialize(particle:, material:)
      @particle = particle
      @material = material
      @energies_mev = []
      @degrader = nil
      yield self if block_given?
    end

    def energy(mev:)
      @energies_mev << mev
      self
    end

    def degrader(thickness_mm: nil, areal_density_g_cm2: nil)
      raise ArgumentError, "Specify one degrader" unless @degrader.nil?
      if thickness_mm.nil? == areal_density_g_cm2.nil?
        raise ArgumentError, "Specify exactly one of thickness_mm or areal_density_g_cm2"
      end
      @degrader = { thickness_mm: thickness_mm, areal_density_g_cm2: areal_density_g_cm2 }
      self
    end

    def to_h
      { particle: @particle, material: @material, energies_mev: @energies_mev, degrader: @degrader }
    end
  end

  class SEERate
    class Table
      def initialize(interpolation:)
        @interpolation = interpolation
        @points = []
      end

      def point(energy_mev: nil, let_mev_cm2_mg: nil, sigma_cm2:)
        @points << { energy_mev: energy_mev, let_mev_cm2_mg: let_mev_cm2_mg, sigma_cm2: sigma_cm2 }
        self
      end

      def to_h
        { kind: :table, interpolation: @interpolation, points: @points }
      end
    end

    def initialize(axis:, device_count:, mission_days: nil, mission_years: nil, poisson: false)
      @axis = axis
      @device_count = device_count
      @mission_days = mission_days
      @mission_years = mission_years
      @poisson = poisson
      @response = nil
      @bins = []
      yield self if block_given?
    end

    def weibull(sigma_sat_cm2:, threshold:, w:, s:, min:, max:)
      raise ArgumentError, "Specify one response" unless @response.nil?
      @response = { kind: :weibull, sigma_sat_cm2: sigma_sat_cm2, threshold: threshold, w: w, s: s, min: min, max: max }
      self
    end

    def table(interpolation: :linear)
      raise ArgumentError, "Specify one response" unless @response.nil?
      table = Table.new(interpolation: interpolation)
      yield table
      @response = table.to_h
      self
    end

    def bin(energy_mev: nil, let_mev_cm2_mg: nil, bin_width: nil, flux_cm2_s: nil, fluence_cm2: nil)
      @bins << { energy_mev: energy_mev, let_mev_cm2_mg: let_mev_cm2_mg, bin_width: bin_width,
                 flux_cm2_s: flux_cm2_s, fluence_cm2: fluence_cm2 }
      self
    end

    def to_h
      { axis: @axis, mission_days: @mission_days, mission_years: @mission_years, device_count: @device_count,
        poisson: @poisson, response: @response, bins: @bins }
    end
  end

  class Shielding
    class Curve
      def initialize(name:)
        @name = name
        @points = []
      end

      def point(al_mm: nil, areal_g_cm2: nil, dose:)
        @points << { depth: Shielding.depth(al_mm, areal_g_cm2), dose: dose }
        self
      end

      def to_h
        { name: @name, points: @points }
      end
    end

    def self.depth(al_mm, areal_g_cm2)
      if al_mm.nil? == areal_g_cm2.nil?
        raise ArgumentError, "Specify exactly one of al_mm: and areal_g_cm2:"
      end
      { al_mm: al_mm, areal_g_cm2: areal_g_cm2 }
    end

    def initialize(material:, unit:, axis: :al_mm, density_g_cm3: nil)
      @material = material
      @unit = unit
      @axis = axis
      @density_g_cm3 = density_g_cm3
      @curves = []
      @queries = []
      @target = nil
      yield self if block_given?
    end

    def curve(name:)
      curve = Curve.new(name: name)
      yield curve
      @curves << curve
      self
    end

    def query(al_mm: nil, areal_g_cm2: nil)
      @queries << Shielding.depth(al_mm, areal_g_cm2)
      self
    end

    def target(dose:, rdm: 1.0)
      @target = { dose: dose, rdm: rdm }
      self
    end

    def to_h
      { material: @material, unit: @unit, axis: @axis, density_g_cm3: @density_g_cm3,
        curves: @curves.map { |curve| curve.to_h }, queries: @queries, target: @target }
    end
  end

  class DDD
    def initialize(material:, reference_particle:, reference_niel_mev_cm2_g:, reference_energy_mev: nil)
      if reference_particle == :electron_1mev
        if !reference_energy_mev.nil? && reference_energy_mev != 1
          raise ArgumentError, "electron_1mev requires a reference energy of 1 MeV"
        end
        reference_particle = :electron
        reference_energy_mev = 1.0
      elsif reference_energy_mev.nil?
        raise ArgumentError, "missing keyword: reference_energy_mev"
      end
      @material = material
      @reference = { material: material, particle: reference_particle,
                     energy_mev: reference_energy_mev, niel_mev_cm2_g: reference_niel_mev_cm2_g }
      @bins = []
      yield self if block_given?
    end

    def bin(energy_mev:, fluence_cm2:, niel_mev_cm2_g:, particle: :proton)
      @bins << { particle: particle, energy_mev: energy_mev,
                 fluence_cm2: fluence_cm2, niel_mev_cm2_g: niel_mev_cm2_g }
      self
    end

    def to_h
      { material: @material, reference: @reference, bins: @bins }
    end
  end

  class TID
    def initialize
      @conditions = []
      yield self if block_given?
    end

    def dose(material:, value:, from:, to:)
      @conditions << { op: :dose,
                       material: material, value: value,
                       from: from, to: to }
      self
    end

    def areal_density(density_g_cm3:, thickness_mm: nil, areal_g_cm2: nil)
      @conditions << { op: :areal_density,
                       density_g_cm3: density_g_cm3, thickness_mm: thickness_mm,
                       areal_g_cm2: areal_g_cm2 }
      self
    end

    def ionizing_estimate(material:, let_mev_cm2_mg:, fluence_cm2:)
      @conditions << { op: :ionizing_estimate,
                       material: material, let_mev_cm2_mg: let_mev_cm2_mg,
                       fluence_cm2: fluence_cm2 }
      self
    end

    def margin(material:, rdm:, design_dose: nil, design_unit: :gy, tested_dose: nil, tested_unit: :gy,
               output_unit: :gy, shielding_mm: nil, eldrs_factor: 1.0, lot_factor: 1.0, tested_material: nil,
               design_gy: nil, tested_gy: nil)
      if !design_gy.nil? && (!design_dose.nil? || design_unit != :gy)
        raise ArgumentError, "design_gy cannot be combined with design_dose or a non-Gy unit"
      end
      if !tested_gy.nil? && (!tested_dose.nil? || tested_unit != :gy)
        raise ArgumentError, "tested_gy cannot be combined with tested_dose or a non-Gy unit"
      end
      design_dose = design_gy if design_dose.nil?
      tested_dose = tested_gy if tested_dose.nil?
      raise ArgumentError, "design_dose is required" if design_dose.nil?

      @conditions << { op: :margin,
                       material: material, shielding_mm: shielding_mm, design_dose: design_dose, design_unit: design_unit,
                       rdm: rdm, eldrs_factor: eldrs_factor, lot_factor: lot_factor,
                       tested_dose: tested_dose, tested_unit: tested_unit, tested_material: tested_material,
                       output_unit: output_unit }
      self
    end

    def to_h
      { conditions: @conditions }
    end
  end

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
