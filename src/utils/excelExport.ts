import * as XLSX from 'xlsx';
import { PatrolReport, OccurrenceReport, WildlifeStrikeReport, VehicleCheckReport } from '../types';
import {
  computeZoneSummaries,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  formatZoneStatusLabel,
  isLegacyPatrolReport,
  resolveZonesForReport
} from './patrolZoneCalculator';
import { getLocalZoneConfig } from '../services/firestoreService';

export const exportAllToExcel = (
  patrols: PatrolReport[],
  occurrences: OccurrenceReport[],
  strikes: WildlifeStrikeReport[],
  vehicles: VehicleCheckReport[] = []
) => {
  const wb = XLSX.utils.book_new();
  const defaultZones = getLocalZoneConfig().zones;

  // Sheet 1: Patroli Harian
  const patrolData = patrols.map((p, idx) => ({
    No: idx + 1,
    'No Dokumen': p.reportNumber,
    'Hari / Tanggal': p.hariTanggal,
    Pleton: p.pleton,
    Dinas: p.dinas,
    'POD (Person on Duty)': p.pod.join(', '),
    'Koordinat Grid Map CGK': p.gridLocation || '-',
    'Waktu Patroli': p.waktuPatroli,
    Durasi: p.durasi,
    Cuaca: p.cuaca,
    Suhu: p.suhu,
    'Situasi Operasional': p.situasiOperasional,
    'Rute Patroli': p.rutePatroli,
    'Versi Zona': isLegacyPatrolReport(p) ? 'Tanpa zona (data lama)' : `v${p.zoneConfigVersion || 1}`,
    'Total Populasi Satwa': p.totalPopulasiTeramati,
    'Rincian Satwa': p.temuanSatwa.map(s => `${s.spesies} (${s.jumlah} ekor)`).join('; '),
    'Kondisi Vegetasi': p.kondisiVegetasi,
    'Kondisi Drainase': p.kondisiDrainase,
    'Potensi Attractant': p.potensiAttractant,
    'Habitat Management': p.habitatManagement,
    'Area Perhatian': p.areaPerhatian,
    'Non-Lethal Mobile': p.nonLethal.mobileDispersal,
    'Non-Lethal Auditory': p.nonLethal.auditoryDeterrent,
    'Non-Lethal Visual': p.nonLethal.visualDeterrent,
    'Selective Lethal Total': p.selectiveLethal.totalLethal,
    Kesimpulan: p.kesimpulan.join(' | '),
    Mitigasi: p.mitigasi.join(' | ')
  }));
  const wsPatrol = XLSX.utils.json_to_sheet(patrolData);
  XLSX.utils.book_append_sheet(wb, wsPatrol, 'Laporan Patroli');

  // Sheet 1B: Data Mentah Observasi Zona (WOR)
  const rawObsRows: Array<Record<string, any>> = [];
  patrols.forEach((p) => {
    if (isLegacyPatrolReport(p)) {
      (p.temuanSatwa || []).forEach((s) => {
        rawObsRows.push({
          Tanggal: p.hariTanggal,
          Pleton: p.pleton,
          Zona: 'Tanpa zona (data lama)',
          'Sub-area': '-',
          Spesies: s.spesies,
          Jumlah: s.jumlah,
          Perilaku: '-',
          Keterangan: s.keterangan || '-',
          DurasiMenit: 0,
          JumlahTitik: 0
        });
      });
    } else {
      const zones = resolveZonesForReport(p, defaultZones);
      const entryMap = new Map((p.zoneEntries || []).map((e) => [e.zoneId, e]));
      (p.zoneFindings || []).forEach((f) => {
        const zObj = zones.find((z) => z.id === f.zoneId);
        const zEntry = entryMap.get(f.zoneId);
        rawObsRows.push({
          Tanggal: p.hariTanggal,
          Pleton: p.pleton,
          Zona: zObj ? zObj.nama : `Zona ${f.zoneId}`,
          'Sub-area': f.subAreaNama || '-',
          Spesies: f.speciesNama,
          Jumlah: f.count,
          Perilaku: f.behavior || '-',
          Keterangan: f.note || '-',
          DurasiMenit: zEntry?.durasiMenit || 0,
          JumlahTitik: zEntry?.jumlahTitik || 0
        });
      });
    }
  });
  if (rawObsRows.length > 0) {
    const wsRawObs = XLSX.utils.json_to_sheet(rawObsRows);
    XLSX.utils.book_append_sheet(wb, wsRawObs, 'Data Mentah WOR');
  }

  // Sheet 2: Occurrence
  const occData = occurrences.map((o, idx) => ({
    No: idx + 1,
    'No Dokumen': o.reportNumber,
    'Hari / Tanggal': o.hariTanggal,
    'Waktu Kejadian': o.waktuKejadian,
    Pleton: o.pleton,
    Dinas: o.dinas,
    POD: o.pod,
    'Koordinat Grid Map CGK': o.gridLocation || '-',
    Lokasi: o.lokasi,
    'Runway / Taxiway / Area': o.runwayTaxiwayArea,
    'Jenis Occurrence': o.jenisOccurrence,
    'Jenis Satwa': o.jenisSatwa,
    'Jumlah (Ekor)': o.jumlahSatwa,
    'Kondisi Satwa': o.kondisiSatwa,
    'Aktivitas / Pergerakan': o.aktivitasPergerakan,
    Cuaca: o.cuaca,
    Suhu: o.suhu,
    Visibility: o.visibility,
    'Kondisi RWY/TWY': o.kondisiRunwayTaxiway,
    'Pergerakan Pesawat': o.aktivitasPergerakanPesawat,
    'Potensi Hazard': o.jenisPotensiHazard,
    'Dampak Operasi': o.potensiDampakOperasi,
    'Hasil Penanganan': o.hasilPenanganan,
    Status: o.status,
    'Rekomendasi / Mitigasi': o.rekomendasiMitigasi.join(' | '),
    Dokumentasi: o.fotoVideoAda ? 'Ada' : 'Tidak Ada'
  }));
  const wsOcc = XLSX.utils.json_to_sheet(occData);
  XLSX.utils.book_append_sheet(wb, wsOcc, 'Laporan Occurrence');

  // Sheet 3: Strike
  const strikeData = strikes.map((s, idx) => ({
    No: idx + 1,
    'No Dokumen': s.reportNumber,
    'Hari / Tanggal': s.hariTanggal,
    'Waktu Kejadian': s.waktuKejadian,
    Pleton: s.pleton,
    Dinas: s.dinas,
    POD: s.pod,
    'Koordinat Grid Map CGK': s.gridLocation || '-',
    Lokasi: s.lokasi,
    'Runway / Taxiway': s.runwayTaxiway,
    'Sumber Info': s.sumberInformasi,
    Maskapai: s.operatorAirline,
    'Flight No': s.flightNumber,
    'Aircraft Type': s.aircraftType,
    Registrasi: s.registration,
    'Origin - Destination': `${s.origin} - ${s.destination}`,
    'Posisi Pesawat': s.posisiPesawat,
    'Jenis Wildlife': s.jenisWildlife,
    Jumlah: s.jumlahWildlife,
    Identifikasi: s.identifikasi,
    Kondisi: s.kondisiWildlife,
    'Fase Penerbangan': s.fasePenerbangan,
    'Bagian Pesawat Terdampak': s.bagianPesawatTerdampak,
    'Indikasi Kerusakan': s.indikasiKerusakan,
    'Bagian Kerusakan': s.bagianKerusakan,
    'Dampak Penerbangan': s.dampakPenerbangan,
    'Spesies Investigasi': s.investigasiAwal.spesies,
    Hotspot: s.investigasiAwal.lokasiHotspot,
    Status: s.statusLaporan,
    'Tindak Lanjut': s.tindakLanjut ? 'Ya' : 'Tidak'
  }));
  const wsStrike = XLSX.utils.json_to_sheet(strikeData);
  XLSX.utils.book_append_sheet(wb, wsStrike, 'Laporan Wildlife Strike');

  // Sheet 4: Pengecekan Kendaraan Operasional
  const vehicleData = vehicles.map((v, idx) => ({
    No: idx + 1,
    'No Dokumen': v.reportNumber,
    'Hari / Tanggal': v.hariTanggal,
    Dinas: v.dinas,
    Pleton: v.pleton,
    'Waktu Pengecekan': v.waktuPengecekan,
    'No. Lambung': v.nomorLambung,
    'Plat Nomor': v.platNomor,
    'Merk / Tipe': v.merkModel,
    'Odometer (KM)': v.odometerKM,
    'Level BBM': v.levelBBM,
    'Status Kelayakan': v.statusKelayakan,
    'Rotari Airside': v.lampuRotaryStroboAirside,
    'Oli & Radiator': v.oliMesinCoolant,
    'Sistem Rem': v.sistemRemTangan,
    'Kondisi Ban': v.kondisiBanTekanan,
    'Lampu Utama': v.lampuUtamaJauhDekat,
    'Radio HT Airside': v.radioAirsideHT,
    'Bird Scarer': v.birdScarerSoundMegaphone,
    'Laser Burung': v.laserBirdDisperser,
    'Pistol Suar (Flare)': v.pyroFlareGun,
    'Amunisi Suar (Butir)': v.amunisiFlareButir,
    'Teropong': v.binokularTeropong,
    'Senter Taktis': v.senterTaktisSearchlight,
    'APAR Kendaraan': v.aparKendaraan,
    'Kotak P3K': v.kotakP3K,
    'Petugas Menyerahkan': v.petugasMenyerahkan,
    'Petugas Menerima': v.petugasMenerima,
    'Supervisor Lead': v.supervisorLead,
    'Catatan Kerusakan': v.catatanKerusakanKendala || '-',
    'Catatan Serah Terima': v.catatanSerahTerima || '-'
  }));
  const wsVehicle = XLSX.utils.json_to_sheet(vehicleData);
  XLSX.utils.book_append_sheet(wb, wsVehicle, 'Pengecekan Kendaraan');

  // Summary sheet
  const summary = [
    { Parameter: 'Nama Unit', Nilai: 'Unit Wildlife Hazard PT Angkasa Pura Indonesia' },
    { Parameter: 'Total Laporan Patroli Tercatat', Nilai: patrols.length },
    { Parameter: 'Total Laporan Occurrence', Nilai: occurrences.length },
    { Parameter: 'Total Insiden Wildlife Strike', Nilai: strikes.length },
    { Parameter: 'Total Laporan Pengecekan Kendaraan', Nilai: vehicles.length },
    { Parameter: 'Total Populasi Satwa Teramati (Patroli)', Nilai: patrols.reduce((acc, p) => acc + p.totalPopulasiTeramati, 0) },
    { Parameter: 'Insiden Strike Ada Kerusakan', Nilai: strikes.filter(s => s.indikasiKerusakan === 'Ada').length },
    { Parameter: 'Kendaraan Siap Operasi', Nilai: vehicles.filter(v => v.statusKelayakan.includes('SERVICEABLE') && !v.statusKelayakan.includes('LIMITATION')).length },
    { Parameter: 'Tanggal Export Data', Nilai: new Date().toLocaleString('id-ID') }
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summary);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Eksekutif');

  XLSX.writeFile(wb, `Rekapitulasi_Laporan_Wildlife_Hazard_AP_${new Date().toISOString().slice(0, 10)}.xlsx`);
};

export const exportSinglePatrolToExcel = (report: PatrolReport) => {
  const wb = XLSX.utils.book_new();
  const isLegacy = isLegacyPatrolReport(report);
  const zones = resolveZonesForReport(report, getLocalZoneConfig().zones);

  // Sheet 1: Data Mentah Observasi (kolom wajib: Tanggal, Pleton, Zona, Sub-area, Spesies, Jumlah, Perilaku, Keterangan, DurasiMenit, JumlahTitik)
  let rawDataRows: Array<Record<string, any>> = [];
  if (isLegacy) {
    rawDataRows = (report.temuanSatwa || []).map((s) => ({
      Tanggal: report.hariTanggal,
      Pleton: report.pleton,
      Zona: 'Tanpa zona (data lama)',
      'Sub-area': '-',
      Spesies: s.spesies,
      Jumlah: s.jumlah,
      Perilaku: '-',
      Keterangan: s.keterangan || '-',
      DurasiMenit: 0,
      JumlahTitik: 0
    }));
    if (rawDataRows.length === 0) {
      rawDataRows.push({
        Tanggal: report.hariTanggal,
        Pleton: report.pleton,
        Zona: 'Tanpa zona (data lama)',
        'Sub-area': '-',
        Spesies: 'Nihil',
        Jumlah: 0,
        Perilaku: '-',
        Keterangan: '-',
        DurasiMenit: 0,
        JumlahTitik: 0
      });
    }
  } else {
    const entryMap = new Map((report.zoneEntries || []).map((e) => [e.zoneId, e]));
    const findings = report.zoneFindings || [];
    rawDataRows = findings.map((f) => {
      const zObj = zones.find((z) => z.id === f.zoneId);
      const zEntry = entryMap.get(f.zoneId);
      return {
        Tanggal: report.hariTanggal,
        Pleton: report.pleton,
        Zona: zObj ? zObj.nama : `Zona ${f.zoneId}`,
        'Sub-area': f.subAreaNama || '-',
        Spesies: f.speciesNama,
        Jumlah: f.count,
        Perilaku: f.behavior || '-',
        Keterangan: f.note || '-',
        DurasiMenit: zEntry?.durasiMenit || 0,
        JumlahTitik: zEntry?.jumlahTitik || 0
      };
    });
    if (rawDataRows.length === 0) {
      rawDataRows.push({
        Tanggal: report.hariTanggal,
        Pleton: report.pleton,
        Zona: 'Seluruh Zona (Nihil / Tidak diamati)',
        'Sub-area': '-',
        Spesies: 'Nihil',
        Jumlah: 0,
        Perilaku: '-',
        Keterangan: '-',
        DurasiMenit: 0,
        JumlahTitik: 0
      });
    }
  }
  const wsRaw = XLSX.utils.json_to_sheet(rawDataRows);
  XLSX.utils.book_append_sheet(wb, wsRaw, 'Data Mentah');

  // Sheet 2: Ringkasan (Ringkasan per Zona + Rekap Spesies Lintas Zona + Info Umum)
  const summaryRows: Array<Record<string, any>> = [
    { Kategori: 'INFO LAPORAN', Item: 'No Dokumen', Status_Atau_Sebaran: report.reportNumber, Nilai: '' },
    { Kategori: 'INFO LAPORAN', Item: 'Hari / Tanggal', Status_Atau_Sebaran: report.hariTanggal, Nilai: '' },
    { Kategori: 'INFO LAPORAN', Item: 'Pleton / Dinas', Status_Atau_Sebaran: `${report.pleton} / ${report.dinas}`, Nilai: '' },
    { Kategori: 'INFO LAPORAN', Item: 'Petugas POD', Status_Atau_Sebaran: report.pod.join(', '), Nilai: '' },
    { Kategori: 'INFO LAPORAN', Item: 'Rute Patroli', Status_Atau_Sebaran: report.rutePatroli, Nilai: '' },
    { Kategori: 'INFO LAPORAN', Item: 'Versi Konfigurasi Zona', Status_Atau_Sebaran: isLegacy ? 'Tanpa zona (data lama)' : `v${report.zoneConfigVersion || 1}`, Nilai: '' }
  ];

  if (!isLegacy) {
    const zoneSummaries = computeZoneSummaries(zones, report.zoneEntries || [], report.zoneFindings || []);
    const speciesRecap = computeSpeciesCrossZoneRecap(zones, report.zoneFindings || []);
    const totalPop = computeTotalPopulasiFromFindings(report.zoneFindings || []);

    zoneSummaries.forEach((zs) => {
      summaryRows.push({
        Kategori: 'RINGKASAN ZONA',
        Item: zs.zoneName,
        Status_Atau_Sebaran: zs.status === 'tidak_diamati' && zs.alasan ? `${formatZoneStatusLabel(zs.status)} (${zs.alasan})` : formatZoneStatusLabel(zs.status),
        Nilai: `${zs.totalEkor} ekor (${zs.speciesCount} spesies, ${zs.durasiMenit} mnt, ${zs.jumlahTitik} titik)`
      });
    });

    speciesRecap.forEach((sr) => {
      summaryRows.push({
        Kategori: 'REKAP SPESIES',
        Item: sr.speciesName,
        Status_Atau_Sebaran: sr.zoneSpreadText,
        Nilai: `${sr.totalEkor} ekor`
      });
    });

    summaryRows.push({
      Kategori: 'TOTAL',
      Item: 'Total Populasi Teramati',
      Status_Atau_Sebaran: 'Otomatis seluruh zona',
      Nilai: `${totalPop} ekor`
    });
  } else {
    summaryRows.push({
      Kategori: 'TOTAL',
      Item: 'Total Populasi Teramati',
      Status_Atau_Sebaran: 'Tanpa zona (data lama)',
      Nilai: `${report.totalPopulasiTeramati || 0} ekor`
    });
  }

  summaryRows.push({
    Kategori: 'PENGENDALIAN',
    Item: 'Total Selective Lethal',
    Status_Atau_Sebaran: (report.selectiveLethal?.items || [])
      .map((it) => `${it.spesies}: ${it.jumlah}${it.zoneId ? ` [Z${it.zoneId}${it.subAreaNama ? `-${it.subAreaNama}` : ''}]` : ''}`)
      .join('; ') || 'Nihil',
    Nilai: `${report.selectiveLethal?.totalLethal || 0} ekor`
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  XLSX.writeFile(wb, `${report.reportNumber.replace(/\//g, '_')}.xlsx`);
};
