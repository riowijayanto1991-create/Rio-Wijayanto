import assert from 'node:assert/strict';
import { buildDailySummaryData, DailySummaryReportItem } from '../src/utils/dailySummaryPdf';
import { OccurrenceReport, PatrolReport, VehicleCheckReport, WildlifeStrikeReport } from '../src/types';

const samplePatrol: PatrolReport = {
  id: 'pat-1',
  reportNumber: 'WHU/WOR/2026/001',
  createdAt: '2026-12-07T08:30:00.000Z',
  hariTanggal: 'Senin, 07 Desember 2026',
  pleton: 'Pleton Alpha',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: ['Rio', 'Budi'],
  waktuPatroli: '08:00 - 10:00',
  durasi: '120 menit',
  cuaca: 'Cerah',
  suhu: '31',
  situasiOperasional: 'Normal',
  rutePatroli: 'RWY 07R - TWY W',
  zoneEntries: [{ zoneId: 1, status: 'ada_temuan' }],
  zoneFindings: [
    {
      id: 'f-1',
      zoneId: 1,
      speciesId: 'kuntul-kerbau',
      speciesNama: 'Kuntul Kerbau (Bubulcus ibis)',
      count: 14,
      behavior: 'mencari makan',
      note: ''
    },
    {
      id: 'f-2',
      zoneId: 1,
      speciesId: 'blekok-sawah',
      speciesNama: 'Blekok Sawah (Ardeola speciosa)',
      count: 6,
      behavior: 'terbang',
      note: ''
    }
  ],
  temuanSatwa: [],
  totalPopulasiTeramati: 20,
  kondisiVegetasi: 'Pendek',
  kondisiDrainase: 'Lancar',
  potensiAttractant: 'Rendah',
  habitatManagement: 'Pemotongan rumput',
  areaPerhatian: '-',
  nonLethal: {
    mobileDispersal: 'Ya',
    auditoryDeterrent: 'Ya',
    visualDeterrent: '-',
    monitoringFlyway: '-'
  },
  selectiveLethal: { items: [], totalLethal: 1 },
  kesimpulan: [],
  mitigasi: []
};

const sampleOccurrence: OccurrenceReport = {
  id: 'occ-1',
  reportNumber: 'WHU/WHR/2026/002',
  createdAt: '2026-12-07T10:15:00.000Z',
  isDraft: true,
  hariTanggal: 'Senin, 07 Desember 2026',
  waktuKejadian: '10:10',
  pleton: 'Pleton Alpha',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Rio',
  lokasi: 'TWY NP3',
  runwayTaxiwayArea: 'TWY',
  jenisOccurrence: 'Incursion',
  kronologi: 'Kawanan burung melintas',
  jenisSatwa: 'Kuntul Kerbau (Bubulcus ibis)',
  jumlahSatwa: 5,
  kondisiSatwa: 'Hidup',
  aktivitasPergerakan: 'Terbang rendah',
  cuaca: 'Cerah',
  suhu: '32',
  visibility: '10 km',
  kondisiRunwayTaxiway: 'Kering',
  aktivitasPergerakanPesawat: 'Sedang',
  jenisPotensiHazard: 'Bird ingestion',
  potensiDampakOperasi: 'Moderate',
  tindakan: {
    deteksiMonitoring: 'Ya',
    mobileDispersal: 'Ya',
    auditoryVisualDeterrent: 'Ya',
    koordinasi: 'ATC',
    tindakanLainnya: '-'
  },
  hasilPenanganan: 'Terkendali',
  status: 'Selesai',
  rekomendasiMitigasi: [],
  fotoVideoAda: false,
  keteranganDokumentasi: ''
};

const sampleStrike: WildlifeStrikeReport = {
  id: 'str-1',
  reportNumber: 'WHU/WSR/2026/001',
  createdAt: '2026-12-07T11:00:00.000Z',
  hariTanggal: 'Senin, 07 Desember 2026',
  waktuKejadian: '10:55',
  pleton: 'Pleton Bravo',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  pod: 'Andi',
  lokasi: 'RWY 25L',
  runwayTaxiway: 'RWY 25L',
  sumberInformasi: 'ATC',
  operatorAirline: 'Garuda Indonesia',
  flightNumber: 'GA-102',
  aircraftType: 'B737-800',
  registration: 'PK-GMA',
  origin: 'CGK',
  destination: 'SUB',
  posisiPesawat: 'Take-off',
  jenisWildlife: 'Elang Bondol (Haliastur indus)',
  jumlahWildlife: 1,
  identifikasi: 'Teridentifikasi',
  kondisiWildlife: 'Mati',
  kronologiStrike: 'Confirmed strike on radome',
  fasePenerbangan: 'Take-off roll',
  bagianPesawatTerdampak: 'Radome',
  indikasiKerusakan: 'Ada',
  bagianKerusakan: 'Radome dent',
  dampakPenerbangan: 'RTO',
  keteranganDampak: '-',
  tindakanUnit: {
    penerimaanInformasi: 'ATC',
    verifikasiLokasi: 'Ya',
    pengumpulanEvidence: 'Ya',
    pengamananPembersihan: 'Ya',
    dispersalPengendalian: 'Ya',
    koordinasi: 'AMC',
    dokumentasi: 'Ada'
  },
  investigasiAwal: {
    spesies: 'Elang Bondol',
    lokasiHotspot: 'RWY 25L',
    kondisiHabitat: '-',
    potensiAttractant: '-',
    polaFlyway: '-',
    indikasiPenyebab: '-'
  },
  mitigasi: [],
  rekomendasi: '',
  evidence: {
    fotoSatwaCarcass: true,
    fotoLokasi: true,
    fotoKerusakan: true,
    video: false,
    evidenceLain: ''
  },
  statusLaporan: 'Initial Report',
  tindakLanjut: true,
  keteranganStatus: ''
};

const sampleVehicle: VehicleCheckReport = {
  id: 'veh-1',
  reportNumber: 'WHU/VEH/2026/001',
  createdAt: '2026-12-07T07:45:00.000Z',
  hariTanggal: 'Senin, 07 Desember 2026',
  dinas: 'Dinas Pagi (08:00 - 20:00)',
  waktuPengecekan: '07:45',
  pleton: 'Pleton Alpha',
  petugasMenyerahkan: 'Nurjaya',
  petugasMenerima: 'Danil',
  supervisorLead: 'Rachmaditya',
  nomorLambung: 'WHU-01',
  platNomor: 'B 9123 PUA',
  merkModel: 'Hilux 4x4',
  odometerKM: 45120,
  levelBBM: 'Full (1/1)',
  oliMesinCoolant: 'Baik / Normal',
  sistemRemTangan: 'Baik / Normal',
  kondisiBanTekanan: 'Baik / Normal',
  lampuUtamaJauhDekat: 'Baik / Normal',
  lampuRotaryStroboAirside: 'Baik / Normal',
  lampuSeinHazardRem: 'Baik / Normal',
  wiperAirPembersih: 'Baik / Normal',
  klaksonSirineAirside: 'Baik / Normal',
  acKabinKelistrikan: 'Baik / Normal',
  kebersihanKendaraan: 'Baik / Normal',
  radioAirsideHT: 'Baik / Normal',
  birdScarerSoundMegaphone: 'Baik / Normal',
  laserBirdDisperser: 'Baik / Normal',
  pyroFlareGun: 'Baik / Normal',
  amunisiFlareButir: 12,
  binokularTeropong: 'Baik / Normal',
  senterTaktisSearchlight: 'Baik / Normal',
  jaringNetGunHandling: 'Baik / Normal',
  aparKendaraan: 'Baik / Normal',
  kotakP3K: 'Baik / Normal',
  toolKitDongkrak: 'Baik / Normal',
  statusKelayakan: 'SIAP OPERASI (SERVICEABLE)',
  catatanKerusakanKendala: '-',
  catatanSerahTerima: '-'
};

const items: DailySummaryReportItem[] = [
  {
    type: 'patrol',
    id: samplePatrol.id,
    number: samplePatrol.reportNumber,
    date: 'Senin, 07 Desember 2026 (08:00 - 10:00)',
    dateIso: '2026-12-07',
    pleton: samplePatrol.pleton,
    dinas: samplePatrol.dinas,
    pod: 'Rio, Budi',
    summary: 'Inspeksi Rute: RWY 07R - TWY W',
    highlight: 'Satwa Teramati: 20 ekor',
    raw: samplePatrol
  },
  {
    type: 'occurrence',
    id: sampleOccurrence.id,
    number: sampleOccurrence.reportNumber,
    date: 'Senin, 07 Desember 2026, 10:10',
    dateIso: '2026-12-07',
    pleton: sampleOccurrence.pleton,
    dinas: sampleOccurrence.dinas,
    pod: sampleOccurrence.pod,
    summary: 'Incursion - Kuntul Kerbau (5 ekor)',
    highlight: 'Status: Selesai',
    raw: sampleOccurrence
  },
  {
    type: 'strike',
    id: sampleStrike.id,
    number: sampleStrike.reportNumber,
    date: 'Senin, 07 Desember 2026, 10:55',
    dateIso: '2026-12-07',
    pleton: sampleStrike.pleton,
    dinas: sampleStrike.dinas,
    pod: sampleStrike.pod,
    summary: 'Garuda Indonesia (GA-102) - Elang Bondol',
    highlight: 'Kerusakan: Ada',
    raw: sampleStrike
  },
  {
    type: 'vehicle',
    id: sampleVehicle.id,
    number: sampleVehicle.reportNumber,
    date: 'Senin, 07 Desember 2026 (07:45)',
    dateIso: '2026-12-07',
    pleton: sampleVehicle.pleton,
    dinas: sampleVehicle.dinas,
    pod: 'Danil (Serah: Nurjaya)',
    summary: 'Hilux 4x4 [WHU-01 / B 9123 PUA]',
    highlight: 'Status: SIAP OPERASI (SERVICEABLE)',
    raw: sampleVehicle
  }
];

const summary = buildDailySummaryData({
  items,
  periodLabel: '07/12/2026',
  generatedBy: 'Rio Wijayanto'
});

assert.equal(summary.totalReports, 4);
assert.equal(summary.officialCount, 3);
assert.equal(summary.draftCount, 1);
assert.deepEqual(summary.countsByType, {
  patrol: 1,
  occurrence: 1,
  strike: 1,
  vehicle: 1
});
assert.equal(summary.totalWildlifeObserved, 26); // 20 (WOR) + 5 (WHR) + 1 (WSR)
assert.equal(summary.totalSelectiveLethal, 1);
assert.equal(summary.strikeDamageCount, 1);
assert.equal(summary.vehicleServiceableCount, 1);
assert.equal(summary.zoneBreakdown.length, 1);
assert.equal(summary.zoneBreakdown[0].totalEkor, 20);
assert.equal(summary.topSpecies[0].species, 'Kuntul Kerbau (Bubulcus ibis)');
assert.equal(summary.topSpecies[0].totalEkor, 19); // 14 + 5
assert.equal(summary.rows.length, 4);
assert.equal(summary.rows[1].status, 'Draft');

console.log('✓ dailySummaryPdf.test.ts passed');
