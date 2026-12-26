import { PatrolReport, OccurrenceReport, WildlifeStrikeReport, VehicleCheckReport, ManagementRecipient, NotificationLog } from '../types';
import {
  evaluateVehicleServiceability,
  formatFuelDisplay,
  formatVehicleCheckWhatsApp,
  formatVehicleTimeSingleWib
} from './vehicleCheckEngine';
import { fmtDec } from './numberFormat';

export const playNotificationSound = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    
    // Play an aviation alert double-chime (Frequency: 880Hz -> 1046Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, ctx.currentTime); // A5
    gain1.gain.setValueAtTime(0.15, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.35);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1046.5, ctx.currentTime + 0.15); // C6
    gain2.gain.setValueAtTime(0.2, ctx.currentTime + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(ctx.currentTime + 0.15);
    osc2.stop(ctx.currentTime + 0.55);
  } catch (err) {
    console.warn('Audio notification chime not allowed by browser yet:', err);
  }
};

import {
  checkPelumpuhanLethalMismatch,
  computeDistinctSpeciesCount,
  computeSpeciesCrossZoneRecap,
  computeTotalPopulasiFromFindings,
  computeZoneSummaries,
  isLegacyPatrolReport,
  resolveZonesForReport
} from './patrolZoneCalculator';
import { getLocalZoneConfig } from '../services/firestoreService';

const resolveWorStatusLabel = (p: PatrolReport): 'Draf' | 'Diajukan' | 'Tervalidasi' => {
  if (p.isDraft || p.reportStatusCode === 'DRAFT') return 'Draf';
  if (p.reportStatusCode === 'VALIDATED' || Boolean(p.signatures?.supervisor?.signedAt)) return 'Tervalidasi';
  return 'Diajukan';
};

const formatWorDinasHeading = (dinas?: string): string => {
  const d = (dinas || '').toLowerCase();
  if (d.includes('pagi')) return 'DINAS PAGI';
  if (d.includes('malam')) return 'DINAS MALAM';
  return dinas ? dinas.toUpperCase() : '-';
};

/**
 * Generates clean, structured Indonesian WhatsApp message for WOR (Wildlife Observation Report)
 * with complete Data Kegiatan + Weather/METAR, Route, Zona 1-6 (3.1-3.7), Pengendalian (IV), Habitat (V),
 * Kesimpulan (VI), and Mitigasi (VII). Zero hidden defaults.
 */
export const generateDetailedPatrolWhatsApp = (p: PatrolReport): string => {
  const isLegacy = isLegacyPatrolReport(p);
  const activeZones = resolveZonesForReport(p, getLocalZoneConfig().zones);
  const statusText = resolveWorStatusLabel(p);
  const podList = Array.isArray(p.pod) ? p.pod.map((item) => item.trim()).filter(Boolean) : p.pod ? [String(p.pod).trim()] : [];
  const podDisplay = podList.length > 0 ? podList.join(', ') : '-';

  const periodeLabel = p.periodePatroli ? `${p.periodePatroli.toUpperCase()} ` : '';
  const dinasHeading = formatWorDinasHeading(p.dinas);
  const sapaanLine = p.sapaanWhatsApp?.trim() ? `${p.sapaanWhatsApp.trim()}\n` : '';

  const sumberMetar = [
    p.sumberCuaca?.trim(),
    p.jamMetar?.trim() ? `METAR ${p.jamMetar.trim()}` : ''
  ]
    .filter(Boolean)
    .join(' • ');

  const coordsInfo = p.coordinates
    ? `• Koordinat GPS: Lat ${fmtDec(p.coordinates.latitude, 5, 'id')}, Long ${fmtDec(p.coordinates.longitude, 5, 'id')} (${fmtDec(p.coordinates.distanceFromArpKm, 2, 'id')} km dari ARP WIII)`
    : '';

  const ruteZoneSummary =
    p.ruteZonaIds && p.ruteZonaIds.length > 0
      ? p.ruteZonaIds
          .slice()
          .sort((a, b) => a - b)
          .map((id) => `Zona ${id}`)
          .join(', ')
      : '-';

  let totalPopulasi = p.totalPopulasiTeramati || 0;
  let jumlahJenis = 0;
  let zoneSectionsText = '';
  let recapText = '';
  let mismatchNote = '';

  if (isLegacy) {
    const legacyRows = p.temuanSatwa || [];
    jumlahJenis = new Set(legacyRows.map((s) => s.spesies.trim().toLowerCase()).filter(Boolean)).size;
    zoneSectionsText =
      legacyRows.length > 0
        ? legacyRows.map((s) => `• ${s.spesies}: ${s.jumlah} ekor${s.keterangan ? ` (${s.keterangan})` : ''}`).join('\n')
        : '• Nihil temuan populasi satwa liar (data tanpa zona)';
    recapText = `• Total Individu: ${totalPopulasi} ekor\n• Jumlah Jenis: ${jumlahJenis} jenis`;
  } else {
    const summaries = computeZoneSummaries(activeZones, p.zoneEntries || [], p.zoneFindings || []);
    const findings = p.zoneFindings || [];
    const recap = computeSpeciesCrossZoneRecap(activeZones, findings);
    totalPopulasi = computeTotalPopulasiFromFindings(findings);
    jumlahJenis = computeDistinctSpeciesCount(findings);
    const mismatch = checkPelumpuhanLethalMismatch(
      findings,
      p.selectiveLethal?.items || [],
      p.selectiveLethal?.totalLethal
    );

    const perZoneBlocks = activeZones.map((zone, idx) => {
      const s = summaries.find((item) => item.zoneId === zone.id);
      const secTitle = `*3.${idx + 1} ${zone.nama}*`;
      if (!s || s.status === 'belum') {
        return `${secTitle}\n• Status: Belum diamati`;
      }
      if (s.status === 'tidak_diamati') {
        return `${secTitle}\n• Status: Tidak diamati${s.alasan ? ` (Alasan: ${s.alasan})` : ''}`;
      }
      const zoneRows = findings.filter((f) => f.zoneId === zone.id && Number(f.count) >= 1);
      const findingLines =
        zoneRows.length > 0
          ? zoneRows
              .map((f) => {
                const subPart = f.subAreaNama ? ` [${f.subAreaNama}]` : '';
                const sidePart = f.sisi ? ` (Sisi: ${f.sisi})` : '';
                const behaviorPart = f.behavior ? `, perilaku: ${f.behavior}` : '';
                const notePart = f.note ? ` — ${f.note}` : '';
                return `  - ${f.speciesNama}: ${f.count} ekor${subPart}${sidePart}${behaviorPart}${notePart}`;
              })
              .join('\n')
          : '  - Nihil (0 ekor)';
      return `${secTitle}\n• Status: ${s.status === 'ada_temuan' ? 'Ada temuan' : 'Nihil'} (${s.durasiMenit} mnt / ${s.jumlahTitik} titik)\n• Subtotal: ${s.totalEkor} ekor (${s.speciesCount} jenis)\n${findingLines}`;
    });

    zoneSectionsText = perZoneBlocks.join('\n\n');

    const recapLines =
      recap.length > 0
        ? recap.map((r, idx) => `  ${idx + 1}. ${r.speciesName}: ${r.totalEkor} ekor (${r.zoneSpreadText})`).join('\n')
        : '  - Nihil temuan satwa liar pada zona yang diamati';

    recapText = `*3.7 Rekapitulasi Jenis Satwa*\n${recapLines}\n• *Total Individu: ${totalPopulasi} ekor*\n• *Jumlah Jenis: ${jumlahJenis} jenis*`;

    if (mismatch.hasMismatch) {
      mismatchNote = `\n• ⚠️ Catatan Konsistensi: Perilaku pelumpuhan tercatat (${mismatch.speciesNames.join(', ')} di Zona ${mismatch.zonesAffected.join(', ')}), namun selective lethal control masih nihil.`;
    }
  }

  const lethalItems =
    p.selectiveLethal?.items && p.selectiveLethal.items.length > 0
      ? p.selectiveLethal.items
          .map((item) => {
            const zInfo = item.zoneId ? ` [Zona ${item.zoneId}${item.subAreaNama ? ` - ${item.subAreaNama}` : ''}]` : '';
            const methodPart = item.metode ? `, metode: ${item.metode}` : '';
            return `  - ${item.spesies}: ${item.jumlah} ekor${zInfo}${methodPart}`;
          })
          .join('\n') + `\n• Total Selective Lethal: ${p.selectiveLethal.totalLethal || 0} ekor`
      : '• Nihil (0 ekor)';

  const kesimpulanItems = (p.kesimpulan || []).map((k) => k.trim()).filter(Boolean);
  const kesimpulanText =
    kesimpulanItems.length > 0
      ? kesimpulanItems.map((k, idx) => `${idx + 1}. ${k}`).join('\n')
      : '-';

  const mitigasiItems = (p.mitigasi || []).map((m) => m.trim()).filter(Boolean);
  const mitigasiText =
    mitigasiItems.length > 0
      ? mitigasiItems.map((m, idx) => `${idx + 1}. ${m}`).join('\n')
      : '-';

  const windLine = [
    p.arahAngin?.trim() || '-',
    p.variasiArahAngin?.trim() ? `(Variasi: ${p.variasiArahAngin.trim()})` : ''
  ]
    .filter(Boolean)
    .join(' ');

  return `*PT ANGKASA PURA INDONESIA*
*ARFF DIVISION – WILDLIFE HAZARD UNIT*
*BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)*
📋 *WILDLIFE OBSERVATION REPORT (WOR)*
*LAPORAN PATROLI ${periodeLabel}${dinasHeading}*

Assalamu'alaikum wr. wb.
${sapaanLine}Mohon izin menyampaikan laporan patroli pengamatan satwa liar (WOR) No. Dokumen *${p.reportNumber || '-'}* (${statusText}).

*I. DATA KEGIATAN*
• No. Dokumen: ${p.reportNumber || '-'}
• Status Laporan: ${statusText}
• Hari / Tanggal: ${p.hariTanggal || '-'}
• Dinas / Pleton: ${p.dinas || '-'} / ${p.pleton || '-'}
• Periode Patroli: ${p.periodePatroli || '-'}
• Waktu Patroli: ${p.waktuPatroli || '-'} (Durasi: ${p.durasi || '-'})
• Kendaraan: ${p.kendaraanKode ? `${p.kendaraanKode}${p.kendaraanPlat ? ` (${p.kendaraanPlat})` : ''}` : '-'}
• POD: ${podDisplay}
• Situasi Operasional: ${p.situasiOperasional?.trim() || '-'}

*Informasi Cuaca & METAR*
• Kondisi Cuaca: ${p.cuaca || '-'}
• Suhu Udara: ${p.suhu || '-'}
• Arah Angin: ${windLine}
• Kecepatan Angin: ${p.kecepatanAngin?.trim() || '-'}
• Visibilitas: ${p.visibilitas?.trim() || '-'}
• Awan: ${p.awan?.trim() || '-'}
• Fenomena Cuaca: ${p.fenomenaCuaca?.trim() || '-'}
• Sumber / Jam METAR: ${sumberMetar || '-'}

*II. RUTE PATROLI*
• Rute Patroli: ${p.rutePatroli?.trim() || '-'}
• Fokus Grid: ${p.gridLocation?.trim() || '-'}
• Cakupan Zona: ${ruteZoneSummary}
${coordsInfo ? `${coordsInfo}\n` : ''}
*III. TEMUAN SATWA LIAR BERDASARKAN ZONA*
${zoneSectionsText}

${recapText}${mismatchNote}

*IV. TINDAKAN PENGENDALIAN*
*4.1 Pengendalian Non-Lethal*
• Mobile Dispersal: ${p.nonLethal?.mobileDispersal?.trim() || '-'}
• Auditory Deterrent: ${p.nonLethal?.auditoryDeterrent?.trim() || '-'}
• Visual Deterrent: ${p.nonLethal?.visualDeterrent?.trim() || '-'}
• Monitoring Flyway Movement: ${p.nonLethal?.monitoringFlyway?.trim() || '-'}

*4.2 Selective Lethal Control*
${lethalItems}

*V. PENGAWASAN HABITAT MANAGEMENT*
• Kondisi Vegetasi: ${p.kondisiVegetasi?.trim() || '-'}
• Kondisi Drainase: ${p.kondisiDrainase?.trim() || '-'}
• Potensi Attractant: ${p.potensiAttractant?.trim() || '-'}
• Tindakan Habitat Management: ${p.habitatManagement?.trim() || '-'}
• Area Perhatian: ${p.areaPerhatian?.trim() || '-'}

*VI. KESIMPULAN*
${kesimpulanText}

*VII. MITIGASI*
${mitigasiText}

• Lampiran Foto: ${p.fotos && p.fotos.length > 0 ? `${p.fotos.length} foto terlampir` : 'Nihil'}

Demikian laporan yang dapat kami sampaikan, mohon arahan dan petunjuk lebih lanjut.
Wassalamu'alaikum wr. wb.

*UNIT WILDLIFE HAZARD*
POD: ${podDisplay}`;
};

export const generateDetailedOccurrenceWhatsApp = (o: OccurrenceReport): string => {
  const mitigasiList = o.rekomendasiMitigasi && o.rekomendasiMitigasi.length > 0
    ? o.rekomendasiMitigasi.map((rm, idx) => `  ${idx + 1}. ${rm}`).join('\n')
    : '  1. Peningkatan intensitas patroli mobile di sektor kejadian.';

  return `*PT ANGKASA PURA INDONESIA*
*ARFF DIVISION - WILDLIFE HAZARD MANAGEMENT UNIT*
*BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)*
━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️ *WHR — WILDLIFE HAZARD REPORT*
_Identifikasi bahaya, evaluasi risiko, dan mitigasi_
*No. Dokumen:* ${o.reportNumber}
*Tanggal Laporan:* ${o.hariTanggal}
━━━━━━━━━━━━━━━━━━━━━━━━━━

*I. DATA OCCURRENCE*
• Hari / Tanggal : ${o.hariTanggal}
• Waktu Kejadian : Pukul ${o.waktuKejadian} WIB
• Pleton / Dinas : ${o.pleton} / ${o.dinas}
• Person on Duty (POD) : ${o.pod}
• Lokasi Kejadian : ${o.lokasi} ${o.gridLocation ? `[CGK ${o.gridLocation}]` : ''}
• Runway / Area : ${o.runwayTaxiwayArea}
• Jenis Occurrence : *${o.jenisOccurrence}*

*II. KRONOLOGI KEJADIAN*
${o.kronologi}

*III. IDENTIFIKASI SATWA*
• Jenis / Spesies Satwa : *${o.jenisSatwa}*
• Jumlah Satwa : *${o.jumlahSatwa} ekor*
• Kondisi Satwa : *${o.kondisiSatwa}*
• Aktivitas / Pergerakan : ${o.aktivitasPergerakan}

*IV. KONDISI OPERASIONAL*
• Cuaca / Suhu : ${o.cuaca} (${o.suhu})
• Jarak Pandang (Visibility) : ${o.visibility}
• Kondisi Runway / Taxiway : ${o.kondisiRunwayTaxiway}
• Aktivitas Pergerakan Pesawat : ${o.aktivitasPergerakanPesawat}

*V. POTENSI HAZARD*
• Jenis Potensi Hazard : ${o.jenisPotensiHazard}
• Potensi Dampak Operasi : ${o.potensiDampakOperasi}

*VI. TINDAKAN YANG DILAKUKAN*
1. Deteksi / monitoring : ${o.tindakan?.deteksiMonitoring || '-'}
2. Mobile dispersal : ${o.tindakan?.mobileDispersal || '-'}
3. Auditory / visual deterrent : ${o.tindakan?.auditoryVisualDeterrent || '-'}
4. Koordinasi (ATC/AMC) : ${o.tindakan?.koordinasi || '-'}
5. Tindakan lainnya : ${o.tindakan?.tindakanLainnya || '-'}

*VII. HASIL PENANGANAN*
• Hasil Penanganan : ${o.hasilPenanganan}
• Status Operasional : *${o.status.toUpperCase()}*

*VIII. REKOMENDASI / MITIGASI*
${mitigasiList}

*IX. DOKUMENTASI & EVIDENCE*
• Status Bukti Fisik : ${o.fotoVideoAda || (o.fotos && o.fotos.length > 0) ? `Ada (${o.fotos?.length || 1} file terlampir)` : 'Tidak Ada'}
${o.keteranganDokumentasi ? `• Catatan Dokumentasi : ${o.keteranganDokumentasi}\n` : ''}━━━━━━━━━━━━━━━━━━━━━━━━━━
_Laporan resmi tersimpan pada Sistem Monitoring & Wildlife Hazard Management (ARFF Division) PT Angkasa Pura Indonesia._`;
};

export const generateDetailedStrikeWhatsApp = (s: WildlifeStrikeReport): string => {
  const mitigasiList = s.mitigasi && s.mitigasi.length > 0
    ? s.mitigasi.map((m, idx) => `  ${idx + 1}. ${m}`).join('\n')
    : '  1. Peningkatan sweeping landasan pacu pasca pergerakan pesawat.';

  return `*PT ANGKASA PURA INDONESIA*
*ARFF DIVISION - WILDLIFE HAZARD MANAGEMENT UNIT*
*BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK/WIII)*
━━━━━━━━━━━━━━━━━━━━━━━━━━
🚨 *WSR — WILDLIFE STRIKE REPORT (ICAO DOC 9388)*
_Pencatatan dugaan atau kejadian wildlife strike, bukti, dampak, dan status verifikasi_
*No. Dokumen:* ${s.reportNumber}
*Tanggal Laporan:* ${s.hariTanggal}
━━━━━━━━━━━━━━━━━━━━━━━━━━

*I. DATA KEJADIAN*
• Hari / Tanggal : ${s.hariTanggal}
• Waktu Kejadian : Pukul ${s.waktuKejadian} WIB
• Pleton / Dinas : ${s.pleton} / ${s.dinas}
• Person on Duty (POD) : ${s.pod}
• Lokasi Kejadian : ${s.lokasi} (${s.runwayTaxiway}) ${s.gridLocation ? `[CGK ${s.gridLocation}]` : ''}
• Sumber Informasi : *${s.sumberInformasi}${s.sumberInformasiLainnya ? ` (${s.sumberInformasiLainnya})` : ''}*

*II. DATA PESAWAT*
• Operator / Maskapai : *${s.operatorAirline}*
• Nomor Penerbangan : *${s.flightNumber}*
• Tipe Pesawat : *${s.aircraftType}* (Registrasi: *${s.registration}*)
• Rute Penerbangan : *${s.origin} ➔ ${s.destination}*
• Posisi Pesawat : ${s.posisiPesawat || '-'}

*III. DATA WILDLIFE*
• Jenis / Spesies Satwa : *${s.jenisWildlife}*
• Jumlah Satwa : *${s.jumlahWildlife} ekor*
• Status Identifikasi : *${s.identifikasi}*
• Kondisi Satwa : *${s.kondisiWildlife}*

*IV. KRONOLOGI WILDLIFE STRIKE*
${s.kronologiStrike}
• *Fase Penerbangan :* *${s.fasePenerbangan}${s.fasePenerbanganLainnya ? ` (${s.fasePenerbanganLainnya})` : ''}*
• *Bagian Pesawat yang Terdampak :* *${s.bagianPesawatTerdampak}*

*V. DAMPAK TERHADAP PESAWAT*
• Indikasi Kerusakan : *${s.indikasiKerusakan.toUpperCase()}*
• Bagian Kerusakan : ${s.bagianKerusakan || '-'}
• Dampak Penerbangan : ${s.dampakPenerbangan}
• Keterangan Dampak : ${s.keteranganDampak || '-'}

*VI. TINDAKAN WILDLIFE HAZARD UNIT*
1. Penerimaan informasi : ${s.tindakanUnit?.penerimaanInformasi || '-'}
2. Verifikasi lokasi : ${s.tindakanUnit?.verifikasiLokasi || '-'}
3. Pengumpulan evidence : ${s.tindakanUnit?.pengumpulanEvidence || '-'}
4. Pengamanan / pembersihan : ${s.tindakanUnit?.pengamananPembersihan || '-'}
5. Dispersal / pengendalian : ${s.tindakanUnit?.dispersalPengendalian || '-'}
6. Koordinasi (ATC/AMC/Airlines) : ${s.tindakanUnit?.koordinasi || '-'}
7. Dokumentasi : ${s.tindakanUnit?.dokumentasi || '-'}

*VII. HASIL INVESTIGASI AWAL*
• Spesies : ${s.investigasiAwal?.spesies || s.jenisWildlife}
• Lokasi / Hotspot : ${s.investigasiAwal?.lokasiHotspot || s.lokasi}
• Kondisi Habitat : ${s.investigasiAwal?.kondisiHabitat || '-'}
• Potensi Attractant : ${s.investigasiAwal?.potensiAttractant || '-'}
• Pola Flyway : ${s.investigasiAwal?.polaFlyway || '-'}
• Indikasi Penyebab : ${s.investigasiAwal?.indikasiPenyebab || '-'}

*VIII. MITIGASI DAN TINDAK LANJUT*
${mitigasiList}
• *Rekomendasi :* ${s.rekomendasi || '-'}

*IX. DOKUMENTASI / EVIDENCE*
• Foto Satwa/Carcass : ${s.evidence?.fotoSatwaCarcass || (s.fotos && s.fotos.length > 0) ? 'Ada' : 'Tidak Ada'}
• Foto Lokasi Kejadian : ${s.evidence?.fotoLokasi ? 'Ada' : 'Tidak Ada'}
• Foto Kerusakan Pesawat : ${s.evidence?.fotoKerusakan ? 'Ada' : 'Tidak Ada'}
• Rekaman Video : ${s.evidence?.video ? 'Ada' : 'Tidak Ada'}
• Evidence Lainnya : ${s.evidence?.evidenceLain || '-'}
${s.keteranganDokumentasi ? `• Catatan Dokumentasi : ${s.keteranganDokumentasi}\n` : ''}
*X. STATUS LAPORAN & RUNWAY STATUS*
• Status Laporan : *${(s.statusLaporan || 'FINAL').toUpperCase()}*
• Tindak Lanjut Diperlukan : ${s.tindakLanjut ? 'Ya' : 'Tidak'}
• Keterangan Status : ${s.keteranganStatus || '-'}
• Status Landasan Pacu : *CLEAR & OPERASIONAL NORMAL*
━━━━━━━━━━━━━━━━━━━━━━━━━━
_Laporan resmi digital telah diinput ke ICAO IBIS Database & Sistem WHMS PT Angkasa Pura Indonesia._`;
};

export const generateDetailedVehicleWhatsApp = (
  v: VehicleCheckReport,
  options?: { withPdfAttachment?: boolean }
): string => {
  return formatVehicleCheckWhatsApp(v, options);
};

/**
 * Main WhatsApp message generator supporting both DETAILED (default) and CONCISE formats.
 */
export const generateWhatsAppMessage = (
  type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE',
  report: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport,
  mode: 'DETAILED' | 'CONCISE' = 'DETAILED'
): string => {

  if (mode === 'DETAILED') {
    if (type === 'VEHICLE') return generateDetailedVehicleWhatsApp(report as VehicleCheckReport);
    if (type === 'STRIKE') return generateDetailedStrikeWhatsApp(report as WildlifeStrikeReport);
    if (type === 'OCCURRENCE') return generateDetailedOccurrenceWhatsApp(report as OccurrenceReport);
    return generateDetailedPatrolWhatsApp(report as PatrolReport);
  }

  // CONCISE format
  if (type === 'VEHICLE') {
    const v = report as VehicleCheckReport;
    const kmStr = typeof v.odometerKM === 'number' ? v.odometerKM.toLocaleString('id-ID') : '-';
    const evalRes = evaluateVehicleServiceability(v);
    return `📋 *[LAPORAN PENGECEKAN KENDARAAN WHU]*
*PT ANGKASA PURA INDONESIA - CGK*
----------------------------------------
*No. Dokumen:* ${v.reportNumber || '-'}
*Tanggal / Jam:* ${v.hariTanggal || '-'} | ${formatVehicleTimeSingleWib(v.waktuPengecekan)}
*Armada:* ${v.nomorLambung || '-'} (${v.platNomor || '-'})${v.merkModel?.trim() ? ` - ${v.merkModel}` : ''}
*Odometer / BBM:* ${kmStr} KM | BBM: ${formatFuelDisplay(v)}
*Status Kelayakan:* *${evalRes.status}*
*Serah Terima:* ${v.petugasMenyerahkan || '-'} -> ${v.petugasMenerima || '-'}
*Mengetahui:* ${v.supervisorLead || '-'}`;
  }

  if (type === 'STRIKE') {
    const s = report as WildlifeStrikeReport;
    return `🚨 *[FLASH REPORT - WILDLIFE STRIKE]*
*SOEKARNO-HATTA AIRPORT (CGK/WIII)*
----------------------------------------
*No. Laporan:* ${s.reportNumber}
*Waktu Kejadian:* ${s.hariTanggal}, Pukul ${s.waktuKejadian}
*Lokasi:* ${s.lokasi} (${s.runwayTaxiway})
*Pesawat:* ${s.operatorAirline} (${s.flightNumber}) - ${s.aircraftType}
*Satwa:* ${s.jenisWildlife} (${s.jumlahWildlife} ekor) - ${s.kondisiWildlife}
*Fase / Dampak:* ${s.fasePenerbangan} | Kerusakan: ${s.indikasiKerusakan}
*Status Landasan:* *CLEAR & OPERASIONAL NORMAL*`;
  }

  if (type === 'OCCURRENCE') {
    const o = report as OccurrenceReport;
    return `⚠️ *[OCCURRENCE REPORT - WILDLIFE]*
*SOEKARNO-HATTA AIRPORT (CGK/WIII)*
----------------------------------------
*No. Laporan:* ${o.reportNumber}
*Waktu Kejadian:* ${o.hariTanggal}, Pukul ${o.waktuKejadian}
*Lokasi:* ${o.lokasi} (${o.runwayTaxiwayArea})
*Satwa:* ${o.jenisSatwa} (${o.jumlahSatwa} ekor) - ${o.kondisiSatwa}
*Tindakan:* ${o.tindakan?.mobileDispersal || 'Patroli WHU'}
*Hasil / Status:* ${o.hasilPenanganan} (${o.status.toUpperCase()})`;
  }

  // PATROL (Ringkas tanpa garis pemisah)
  const p = report as PatrolReport;
  const isLegacy = isLegacyPatrolReport(p);
  const statusText = resolveWorStatusLabel(p);
  const podDisplay = Array.isArray(p.pod) ? (p.pod.filter(Boolean).join(', ') || '-') : (p.pod || '-');

  if (isLegacy) {
    return `*WOR — WILDLIFE OBSERVATION REPORT* (${statusText})
No. Dokumen: ${p.reportNumber || '-'}
• Tanggal: ${p.hariTanggal || '-'} (${p.waktuPatroli || '-'})
• Pleton / Dinas: ${p.pleton || '-'} - ${p.dinas || '-'}
• POD: ${podDisplay}
• Data Zona: Tanpa zona (data lama)
• Total Populasi Teramati: ${p.totalPopulasiTeramati || 0} ekor`;
  }

  const activeZones = resolveZonesForReport(p, getLocalZoneConfig().zones);
  const summaries = computeZoneSummaries(activeZones, p.zoneEntries || [], p.zoneFindings || []);
  const findings = p.zoneFindings || [];
  const totalPopulasi = computeTotalPopulasiFromFindings(findings);
  const distinctSpecies = computeDistinctSpeciesCount(findings);
  const zoneHighlights = summaries
    .filter((s) => s.status === 'ada_temuan')
    .map((s) => `• Zona ${s.zoneId}: ${s.totalEkor} ekor (${s.speciesCount} jenis)`)
    .join('\n');
  const nihil = summaries.filter((s) => s.status === 'nihil').map((s) => `Zona ${s.zoneId}`);
  const notObs = summaries
    .filter((s) => s.status === 'tidak_diamati')
    .map((s) => `Zona ${s.zoneId}: Tidak diamati${s.alasan ? ` (${s.alasan})` : ''}`);

  return `*WOR — WILDLIFE OBSERVATION REPORT* (${statusText})
No. Dokumen: ${p.reportNumber || '-'}
• Tanggal: ${p.hariTanggal || '-'} (${p.waktuPatroli || '-'})
• Pleton / Dinas: ${p.pleton || '-'} - ${p.dinas || '-'}
• POD: ${podDisplay}
${zoneHighlights ? zoneHighlights + '\n' : ''}${nihil.length > 0 ? `• Zona nihil: ${nihil.join(', ')}\n` : ''}${notObs.length > 0 ? `• ${notObs.join('; ')}\n` : ''}• Total Individu: ${totalPopulasi} ekor | Jumlah Jenis: ${distinctSpecies} jenis`;
};

export const createNotificationLogsForRecipients = (
  type: 'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE',
  report: PatrolReport | OccurrenceReport | WildlifeStrikeReport | VehicleCheckReport,
  recipients: ManagementRecipient[]
): NotificationLog[] => {
  const messageSummary = generateWhatsAppMessage(type, report, 'CONCISE');
  const reportNumber = (report as { reportNumber?: string }).reportNumber || 'WHU/OP';

  const titleMap: Record<'PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE', string> = {
    STRIKE: `URGENT STRIKE ALERT: ${reportNumber} - ${(report as WildlifeStrikeReport).flightNumber}`,
    OCCURRENCE: `OCCURRENCE ALERT: ${reportNumber} - ${(report as OccurrenceReport).jenisSatwa}`,
    PATROL: `DAILY PATROL SUMMARY: ${reportNumber} - ${(report as PatrolReport).pleton}`,
    VEHICLE: `LAPORAN KENDARAAN & SERAH TERIMA: ${reportNumber} - ${(report as VehicleCheckReport).nomorLambung}`
  };

  const relevantRecipients = recipients.filter(r => {
    if (type === 'STRIKE') return r.notifyOnStrike || r.notifyOnOccurrence;
    if (type === 'OCCURRENCE') return r.notifyOnOccurrence;
    if (type === 'VEHICLE') return true;
    return r.notifyOnPatrol;
  });

  return relevantRecipients.map((r, idx) => ({
    id: `notif-${Date.now()}-${idx}`,
    timestamp: new Date().toISOString(),
    reportType: type,
    reportNumber,
    title: titleMap[type],
    recipientName: r.name,
    recipientRole: `${r.role} (${r.department})`,
    channel: 'WHATSAPP',
    status: 'TERKIRIM',
    messageSummary: messageSummary.slice(0, 140) + '...'
  }));
};

/**
 * Normalize Indonesian / international phone input into digits-only format for wa.me links.
 * Returns empty string if input has fewer than 8 or more than 15 digits.
 */
export function normalizeWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone || typeof rawPhone !== 'string') return '';
  let digits = rawPhone.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return digits;
}

/**
 * Build a WhatsApp Web / Mobile intent URL targeting either a normalized recipient phone or open group picker.
 */
export function buildWhatsAppShareUrl(message: string, phone?: string | null): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message || '');
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

