#include "G4Box.hh"
#include "G4EmCalculator.hh"
#include "G4EmParameters.hh"
#include "G4Event.hh"
#include "G4GeometryTolerance.hh"
#include "G4HadronicProcessType.hh"
#include "G4HadronicProcessStore.hh"
#include "G4IonTable.hh"
#include "G4IonisParamMat.hh"
#include "G4NistManager.hh"
#include "G4PVPlacement.hh"
#include "G4PVReplica.hh"
#include "G4ParticleGun.hh"
#include "G4ParticleTable.hh"
#include "G4PhysListFactory.hh"
#include "G4ProcessManager.hh"
#include "G4RunManager.hh"
#include "G4Step.hh"
#include "G4StepLimiterPhysics.hh"
#include "G4SystemOfUnits.hh"
#include "G4UserEventAction.hh"
#include "G4UserLimits.hh"
#include "G4UserSteppingAction.hh"
#include "G4VModularPhysicsList.hh"
#include "G4VProcess.hh"
#include "G4VUserDetectorConstruction.hh"
#include "G4VUserPrimaryGeneratorAction.hh"
#include "G4Version.hh"
#include "Randomize.hh"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <regex>
#include <stdexcept>
#include <vector>

namespace {
struct Slab : G4VUserDetectorConstruction {
  Slab(G4String material, double bin, int count, double halfWidth, double step)
      : materialName(material), dz(bin), bins(count), width(halfWidth), maxStep(step) {}

  G4VPhysicalVolume* Construct() override {
    auto* nist = G4NistManager::Instance();
    auto* vacuum = nist->FindOrBuildMaterial("G4_Galactic");
    material = nist->FindOrBuildMaterial(materialName);
    const double thickness = bins * dz;
    auto* world = new G4LogicalVolume(
        new G4Box("world", width + mm, width + mm, thickness + mm), vacuum, "world");
    auto* target = new G4LogicalVolume(
        new G4Box("target", width, width, thickness / 2), material, "target");
    layer = new G4LogicalVolume(new G4Box("layer", width, width, dz / 2), material, "layer");
    auto* placement = new G4PVPlacement(nullptr, {}, world, "world", nullptr, false, 0);
    new G4PVPlacement(nullptr, {0, 0, thickness / 2}, target, "target", world, false, 0);
    new G4PVReplica("layer", layer, target, kZAxis, bins, dz);
    layer->SetUserLimits(&limits);
    return placement;
  }

  G4String materialName;
  double dz;
  int bins;
  double width;
  double maxStep;
  G4UserLimits limits{maxStep};
  G4Material* material = nullptr;
  G4LogicalVolume* layer = nullptr;
};

struct Gun : G4VUserPrimaryGeneratorAction {
  Gun(G4ParticleDefinition* particle, double energy) {
    gun.SetParticleDefinition(particle);
    gun.SetParticleEnergy(energy);
    gun.SetParticlePosition({0, 0, -um});
    gun.SetParticleMomentumDirection({0, 0, 1});
  }
  void GeneratePrimaries(G4Event* event) override { gun.GeneratePrimaryVertex(event); }
  G4ParticleGun gun{1};
};

struct Scores : G4UserEventAction {
  explicit Scores(int bins) : event(bins), sum(bins), sum2(bins) {}
  void BeginOfEventAction(const G4Event*) override {
    std::fill(event.begin(), event.end(), 0);
    primaryReacted = false;
  }
  void EndOfEventAction(const G4Event*) override {
    ++events;
    double total = 0;
    for (std::size_t i = 0; i < event.size(); ++i) {
      total += event[i];
      sum[i] += event[i];
      sum2[i] += event[i] * event[i];
    }
    eventDeposit += total;
  }
  std::vector<double> event, sum, sum2;
  int events = 0, stops = 0, reactions = 0, primaryEscapes = 0;
  bool primaryReacted = false;
  int rearPrimaries = 0;
  double rearPrimaryEnergy = 0, rearPrimaryEnergy2 = 0;
  double front = 0, rear = 0, side = 0, eventDeposit = 0, stopDepth = 0, stopDepth2 = 0;
};

struct ScoreStep : G4UserSteppingAction {
  ScoreStep(const Slab& detector, Scores& totals) : slab(detector), scores(totals) {}
  void UserSteppingAction(const G4Step* step) override {
    const auto* pre = step->GetPreStepPoint();
    const auto* post = step->GetPostStepPoint();
    if (pre->GetPhysicalVolume()->GetLogicalVolume() != slab.layer) return;
    scores.event.at(pre->GetTouchableHandle()->GetCopyNumber()) += step->GetTotalEnergyDeposit();
    const auto* next = post->GetPhysicalVolume();
    const bool exits = !next || next->GetLogicalVolume() != slab.layer;
    const bool primary = step->GetTrack()->GetTrackID() == 1;
    const auto* process = post->GetProcessDefinedStep();
    if (primary && process && process->GetProcessType() == fHadronic &&
        process->GetProcessSubType() == fHadronInelastic)
      scores.primaryReacted = true;
    if (exits) {
      const double z = post->GetPosition().z();
      const double tolerance = G4GeometryTolerance::GetInstance()->GetSurfaceTolerance();
      if (z <= tolerance) {
        scores.front += post->GetKineticEnergy();
      } else if (z >= slab.bins * slab.dz - tolerance) {
        scores.rear += post->GetKineticEnergy();
        if (primary && !scores.primaryReacted) {
          const double energy = post->GetKineticEnergy() / MeV;
          ++scores.rearPrimaries;
          scores.rearPrimaryEnergy += energy;
          scores.rearPrimaryEnergy2 += energy * energy;
        }
      } else {
        scores.side += post->GetKineticEnergy();
      }
    }
    if (!primary) return;
    if (exits) {
      ++scores.primaryEscapes;
    } else if (step->GetTrack()->GetTrackStatus() == fStopAndKill) {
      if (process && process->GetProcessType() == fHadronic) {
        ++scores.reactions;
      } else if (post->GetKineticEnergy() == 0) {
        ++scores.stops;
        const double z = post->GetPosition().z() / mm;
        scores.stopDepth += z;
        scores.stopDepth2 += z * z;
      }
    }
  }
  const Slab& slab;
  Scores& scores;
};

void stopping(const G4ParticleDefinition* particle, const G4Material* material,
              double initial, std::ostream& csv, bool massAttenuation) {
  G4EmCalculator calculator;
  constexpr auto n = 4096;
  const double minimum = 100 * eV;
  auto* hadrons = G4HadronicProcessStore::Instance();
  if (massAttenuation && !hadrons->FindProcess(particle, fHadronInelastic))
    throw std::runtime_error("no hadronic inelastic process for projectile");
  csv << "energy_MeV,electronic_MeV_cm2_g,nuclear_MeV_cm2_g";
  if (massAttenuation) csv << ",inelastic_cm2_g";
  csv << '\n';
  const double scale = gram / (MeV * cm2 * material->GetDensity());
  for (int i = 0; i <= n; ++i) {
    const double energy = i == n ? initial : minimum * std::pow(initial / minimum, double(i) / n);
    const double electronic = calculator.ComputeElectronicDEDX(energy, particle, material);
    const double nuclear = calculator.ComputeNuclearDEDX(energy, particle, material);
    if (!(electronic > 0) || !std::isfinite(electronic + nuclear) || nuclear < 0)
      throw std::runtime_error("invalid stopping power");
    csv << energy / MeV << ',' << electronic * scale << ',' << nuclear * scale;
    if (massAttenuation) {
      const double k = hadrons->GetInelasticCrossSectionPerVolume(particle, energy, material)
                       * gram / (cm2 * material->GetDensity());
      if (!std::isfinite(k) || k < 0) throw std::runtime_error("invalid inelastic attenuation");
      csv << ',' << k;
    }
    csv << '\n';
  }
}
}  // namespace

int main(int argc, char** argv) {
  const bool massAttenuation = argc == 14 && std::string(argv[13]) == "--mass-attenuation";
  const bool rearScore = argc == 14 && std::string(argv[13]) == "--rear-score";
  if (argc != 13 && !massAttenuation && !rearScore) {
    std::cerr << "usage: transport LIST MATERIAL PARTICLE ENERGY_MEV BIN_MM BINS"
                 " HALFWIDTH_MM STEP_MM CUT_MM SEED EVENTS OUTPUT_PREFIX [--mass-attenuation|--rear-score]\n";
    return 2;
  }
  try {
    const double energy = std::stod(argv[4]) * MeV;
    const double bin = std::stod(argv[5]) * mm;
    const int bins = std::stoi(argv[6]);
    const double halfWidth = std::stod(argv[7]) * mm;
    const double step = std::stod(argv[8]) * mm;
    const double cut = std::stod(argv[9]) * mm;
    const long seed = std::stol(argv[10]);
    const int histories = std::stoi(argv[11]);
    if (massAttenuation && histories != 0)
      throw std::runtime_error("--mass-attenuation requires EVENTS=0");
    if (rearScore && histories <= 0)
      throw std::runtime_error("--rear-score requires EVENTS>0");
    const std::string prefix = argv[12];
    CLHEP::RanecuEngine engine;
    G4Random::setTheEngine(&engine);
    G4Random::setTheSeed(seed);
    G4RunManager run;
    auto* slab = new Slab(argv[2], bin, bins, halfWidth, step);
    run.SetUserInitialization(slab);
    G4PhysListFactory factory(0);
    if (!factory.IsReferencePhysList(argv[1])) throw std::runtime_error("unknown physics list");
    auto* physics = factory.GetReferencePhysList(argv[1]);
    auto* limiter = new G4StepLimiterPhysics;
    limiter->SetApplyToAll(true);
    physics->RegisterPhysics(limiter);
    physics->SetDefaultCutValue(cut);
    run.SetUserInitialization(physics);
    run.Initialize();
    auto* particle = G4ParticleTable::GetParticleTable()->FindParticle(argv[3]);
    std::cmatch ion;
    if (!particle && histories == 0 && std::regex_match(argv[3], ion, std::regex("ion:([1-9][0-9]?):([1-9][0-9]{0,2})"))) {
      particle = G4IonTable::GetIonTable()->GetIon(std::stoi(ion[1]), std::stoi(ion[2]), 0.);
    }
    if (!particle) throw std::runtime_error("unknown particle");
    std::cout << std::setprecision(17) << G4Version << " physics=" << argv[1]
              << " density_g_cm3=" << slab->material->GetDensity() / (gram / cm3)
              << " I_eV=" << slab->material->GetIonisation()->GetMeanExcitationEnergy() / eV
              << " nuclear_transport_limit_MeV=" << G4EmParameters::Instance()->MaxNIELEnergy() / MeV
              << " production_cut_mm=" << physics->GetDefaultCutValue() / mm << '\n';
    particle->GetProcessManager()->DumpInfo();

    if (!histories) {
      run.BeamOn(0);
      std::ofstream csv(prefix + ".csv");
      csv.exceptions(std::ios::badbit | std::ios::failbit);
      csv << std::setprecision(17);
      stopping(particle, slab->material, energy, csv, massAttenuation);
      return 0;
    }
    auto* scores = new Scores(bins);
    run.SetUserAction(new Gun(particle, energy));
    run.SetUserAction(scores);
    run.SetUserAction(new ScoreStep(*slab, *scores));
    run.BeamOn(histories);
    if (scores->events != histories ||
        scores->stops + scores->reactions + scores->primaryEscapes != scores->events)
      throw std::runtime_error("incomplete event/primary accounting");

    std::ofstream csv(prefix + ".csv");
    csv.exceptions(std::ios::badbit | std::ios::failbit);
    csv << std::setprecision(17) << "bin_mid_mm,bin_width_mm,events,sum_MeV,sum_sq_MeV2\n";
    for (int i = 0; i < bins; ++i) {
      csv << (i + .5) * bin / mm << ',' << bin / mm << ',' << scores->events << ','
          << scores->sum[i] / MeV << ',' << scores->sum2[i] / (MeV * MeV) << '\n';
    }
    std::ofstream summary(prefix + "-events.csv");
    summary.exceptions(std::ios::badbit | std::ios::failbit);
    summary << std::setprecision(17)
            << "events,stops,primary_terminal_hadronic,primary_escapes,stop_depth_sum_mm,"
               "stop_depth_sum_sq_mm2,deposited_MeV,escaped_front_MeV,escaped_rear_MeV,"
               "escaped_side_MeV\n"
            << scores->events << ',' << scores->stops << ',' << scores->reactions << ','
            << scores->primaryEscapes << ',' << scores->stopDepth << ',' << scores->stopDepth2
            << ',' << scores->eventDeposit / MeV << ',' << scores->front / MeV << ','
            << scores->rear / MeV << ',' << scores->side / MeV << '\n';
    if (rearScore) {
      std::ofstream rear(prefix + "-rear.csv");
      rear.exceptions(std::ios::badbit | std::ios::failbit);
      rear << std::setprecision(17) << "events,rear_primaries,sum_MeV,sum_sq_MeV2\n"
           << scores->events << ',' << scores->rearPrimaries << ',' << scores->rearPrimaryEnergy
           << ',' << scores->rearPrimaryEnergy2 << '\n';
    }
    return 0;
  } catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
  }
}
