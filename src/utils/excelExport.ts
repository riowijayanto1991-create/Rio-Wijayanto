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
import type { AppLanguage } from '../i18n/types';
import { getRuntimeSpeciesOverrides, translateStatic } from '../i18n/translator';
import {
  formatOtherOptionLabel,
  formatZoneDisplayName,
  getDomainLabel,
  getShiftDisplay,
  resolveCanonicalCode
} from '../i18n/domainCodes';
import { formatDurationText, formatLocaleDate, formatLocaleDateTime, formatLocaleTime } from './i18nFormat';
import {
  DEFAULT_DAMAGING_CATEGORIES,
  isCategoryConsideredDamaging,
  resolveStrikeDamageCategory
} from './strikeRateEngine';
import { sanitizeCorporateText } from './corporateTextRules';

function cleanXlsx(value: unknown, fallback = '-'): string {
  if (value === null || value === undefined) return fallback;
  const trimmed = String(value).trim();
  return trimmed ? sanitizeCorporateText(trimmed) : fallback;
}

function formatExcelSpeciesName(rawName: string | undefined, lang: AppLanguage): string {
  const clean = (rawName || '').trim();
  if (!clean) return '-';
  if (clean.toLowerCase().startsWith('lainnya (belum terdaftar)')) {
    return formatOtherOptionLabel(lang);
  }
  if (lang === 'en') {
    const overrides = getRuntimeSpeciesOverrides();
    if (overrides[clean] && overrides[clean].trim()) {
      return overrides[clean].trim();
    }
  }
  return clean;
}

export const exportAllToExcel = (
  patrols: PatrolReport[],
  occurrences: OccurrenceReport[],
  strikes: WildlifeStrikeReport[],
  vehicles: VehicleCheckReport[] = [],
  lang: AppLanguage = 'id'
) => {
  const wb = XLSX.utils.book_new();
  const defaultZones = getLocalZoneConfig().zones;
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const indUnit = t('glossary.individualsUnit');

  // Sheet 1: Patroli Harian
  const patrolData = patrols.map((p, idx) => ({
    [t('excel.colNo')]: idx + 1,
    [t('excel.colDocNo')]: p.reportNumber,
    [t('excel.colDayDate')]: formatLocaleDate(p.hariTanggal, lang),
    [t('excel.colPlatoon')]: getDomainLabel('platoon', p.pleton, lang),
    [t('excel.colShift')]: getShiftDisplay(p.dinas, lang),
    [t('excel.colPod')]: p.pod.join(', '),
    [t('excel.colGrid')]: p.gridLocation || '-',
    [t('excel.colPatrolTime')]: formatLocaleTime(p.waktuPatroli, lang, true),
    [t('excel.colDuration')]: formatDurationText(p.durasi, lang),
    [t('excel.colWeather')]: getDomainLabel('weather', p.cuaca, lang),
    [t('excel.colTemp')]: p.suhu,
    [t('excel.colOpsSituation')]: p.situasiOperasional,
    [t('excel.colRoute')]: p.rutePatroli,
    [t('excel.colZoneVersion')]: isLegacyPatrolReport(p)
      ? formatZoneDisplayName('Tanpa zona (data lama)', lang)
      : `v${p.zoneConfigVersion || 1}`,
    [t('excel.colTotalPop')]: p.totalPopulasiTeramati,
    [t('excel.colSpeciesDetail')]: p.temuanSatwa
      .map((s) => `${formatExcelSpeciesName(s.spesies, lang)} (${s.jumlah} ${indUnit})`)
      .join('; '),
    [t('excel.colVeg')]: p.kondisiVegetasi,
    [t('excel.colDrain')]: p.kondisiDrainase,
    [t('excel.colAttractant')]: p.potensiAttractant,
    [t('excel.colHabitat')]: p.habitatManagement,
    [t('excel.colAttention')]: p.areaPerhatian,
    [t('excel.colNonLethalMob')]: p.nonLethal.mobileDispersal,
    [t('excel.colNonLethalAud')]: p.nonLethal.auditoryDeterrent,
    [t('excel.colNonLethalVis')]: p.nonLethal.visualDeterrent,
    [t('excel.colLethalTotal')]: p.selectiveLethal.totalLethal,
    [t('excel.colConclusion')]: p.kesimpulan.join(' | '),
    [t('excel.colMitigation')]: p.mitigasi.join(' | ')
  }));
  const wsPatrol = XLSX.utils.json_to_sheet(patrolData);
  XLSX.utils.book_append_sheet(wb, wsPatrol, t('excel.sheetPatrol').slice(0, 31));

  // Sheet 1B: Data Mentah Observasi Zona (WOR)
  const rawObsRows: Array<Record<string, any>> = [];
  patrols.forEach((p) => {
    if (isLegacyPatrolReport(p)) {
      (p.temuanSatwa || []).forEach((s) => {
        rawObsRows.push({
          [t('excel.colDate')]: formatLocaleDate(p.hariTanggal, lang),
          [t('excel.colPlatoon')]: getDomainLabel('platoon', p.pleton, lang),
          [t('excel.colZone')]: formatZoneDisplayName('Tanpa zona (data lama)', lang),
          [t('excel.colSubArea')]: '-',
          [t('excel.colSpecies')]: formatExcelSpeciesName(s.spesies, lang),
          [t('excel.colQty')]: s.jumlah,
          [t('excel.colBehavior')]: '-',
          [t('excel.colNote')]: s.keterangan || '-',
          [t('excel.colDurMin')]: 0,
          [t('excel.colPointCount')]: 0
        });
      });
    } else {
      const zones = resolveZonesForReport(p, defaultZones);
      const entryMap = new Map((p.zoneEntries || []).map((e) => [e.zoneId, e]));
      (p.zoneFindings || []).forEach((f) => {
        const zObj = zones.find((z) => z.id === f.zoneId);
        const zEntry = entryMap.get(f.zoneId);
        rawObsRows.push({
          [t('excel.colDate')]: formatLocaleDate(p.hariTanggal, lang),
          [t('excel.colPlatoon')]: getDomainLabel('platoon', p.pleton, lang),
          [t('excel.colZone')]: formatZoneDisplayName(zObj ? zObj.nama : `Zona ${f.zoneId}`, lang),
          [t('excel.colSubArea')]: f.subAreaNama || '-',
          [t('excel.colSpecies')]: formatExcelSpeciesName(f.speciesNama, lang),
          [t('excel.colQty')]: f.count,
          [t('excel.colBehavior')]: f.behavior ? getDomainLabel('observationBehavior', f.behavior, lang) : '-',
          [t('excel.colNote')]: f.note || '-',
          [t('excel.colDurMin')]: zEntry?.durasiMenit || 0,
          [t('excel.colPointCount')]: zEntry?.jumlahTitik || 0
        });
      });
    }
  });
  if (rawObsRows.length > 0) {
    const wsRawObs = XLSX.utils.json_to_sheet(rawObsRows);
    XLSX.utils.book_append_sheet(wb, wsRawObs, t('excel.sheetRawWor').slice(0, 31));
  }

  // Sheet 2: Occurrence (WHR)
  const occData = occurrences.map((o, idx) => ({
    [t('excel.colNo')]: idx + 1,
    [t('excel.colDocNo')]: o.reportNumber,
    'Referensi WOR': cleanXlsx(o.linkedWorNumber),
    [t('excel.colDayDate')]: formatLocaleDate(o.hariTanggal, lang),
    [t('excel.colIncidentTime')]: formatLocaleTime(o.waktuKejadian, lang, true),
    [t('excel.colPlatoon')]: getDomainLabel('platoon', o.pleton, lang),
    [t('excel.colShift')]: getShiftDisplay(o.dinas, lang),
    [t('excel.colPodShort')]: cleanXlsx(o.pod),
    [t('excel.colGrid')]: cleanXlsx(o.gridLocation),
    [t('excel.colLocation')]: cleanXlsx(o.lokasi),
    [t('excel.colRwyArea')]: cleanXlsx(o.runwayTaxiwayArea),
    [t('excel.colOccType')]: cleanXlsx(o.jenisOccurrence),
    [t('excel.colSpeciesType')]: cleanXlsx(formatExcelSpeciesName(o.jenisSatwa, lang)),
    [t('excel.colQtyEkor')]: o.jumlahSatwa,
    [t('excel.colAnimalCond')]: getDomainLabel('animalCondition', o.kondisiSatwa, lang),
    [t('excel.colMovement')]: cleanXlsx(o.aktivitasPergerakan),
    [t('excel.colWeather')]: getDomainLabel('weather', o.cuaca, lang),
    [t('excel.colTemp')]: cleanXlsx(o.suhu),
    [t('excel.colVisibility')]: cleanXlsx(o.visibility),
    [t('excel.colRwyCond')]: cleanXlsx(o.kondisiRunwayTaxiway),
    [t('excel.colTraffic')]: cleanXlsx(o.aktivitasPergerakanPesawat),
    [t('excel.colHazard')]: cleanXlsx(o.jenisPotensiHazard),
    [t('excel.colImpactOps')]: cleanXlsx(o.potensiDampakOperasi),
    'Inherent Risk Tier': cleanXlsx(o.riskAssessment?.inherentTier, 'INSUFFICIENT DATA'),
    'Residual Risk Tier': cleanXlsx(o.riskAssessment?.residualTier, 'INSUFFICIENT DATA'),
    'Verifikasi Mitigasi': o.riskAssessment?.mitigationEffectivenessVerified ? 'Terverifikasi' : 'Belum terverifikasi',
    [t('excel.colOutcome')]: cleanXlsx(o.hasilPenanganan),
    [t('excel.colStatus')]: getDomainLabel('occurrenceStatus', o.status, lang),
    [t('excel.colRecMitigation')]: cleanXlsx(o.rekomendasiMitigasi.join(' | ')),
    [t('excel.colDocs')]: o.fotoVideoAda ? t('forms.shared.yesAda') : t('forms.shared.noTidak')
  }));
  const wsOcc = XLSX.utils.json_to_sheet(occData);
  XLSX.utils.book_append_sheet(wb, wsOcc, t('excel.sheetOccurrence').slice(0, 31));

  // Sheet 3: Strike (WSR)
  const strikeData = strikes.map((s, idx) => {
    const damageCategory = resolveStrikeDamageCategory(s);
    return {
      [t('excel.colNo')]: idx + 1,
      [t('excel.colDocNo')]: s.reportNumber,
      'Klasifikasi Insiden': cleanXlsx(s.incidentClassification, 'Reported Wildlife Strike'),
      'Referensi WOR': cleanXlsx(s.linkedWorNumber),
      'Referensi WHR': cleanXlsx(s.linkedWhrNumber),
      [t('excel.colDayDate')]: formatLocaleDate(s.hariTanggal, lang),
      [t('excel.colIncidentTime')]: formatLocaleTime(s.waktuKejadian, lang, true),
      [t('excel.colPlatoon')]: getDomainLabel('platoon', s.pleton, lang),
      [t('excel.colShift')]: getShiftDisplay(s.dinas, lang),
      [t('excel.colPodShort')]: cleanXlsx(s.pod),
      [t('excel.colGrid')]: cleanXlsx(s.gridLocation),
      [t('excel.colLocation')]: cleanXlsx(s.lokasi),
      [t('excel.colRwyTwy')]: cleanXlsx(s.runwayTaxiway),
      [t('excel.colInfoSource')]: getDomainLabel('sourceInfo', s.sumberInformasi, lang),
      [t('excel.colAirline')]: cleanXlsx(s.operatorAirline),
      [t('excel.colFlightNo')]: cleanXlsx(s.flightNumber),
      [t('excel.colAircraftType')]: cleanXlsx(s.aircraftType),
      [t('excel.colReg')]: cleanXlsx(s.registration),
      [t('excel.colOrigDest')]: `${s.origin} - ${s.destination}`,
      [t('excel.colAircraftPos')]: cleanXlsx(s.posisiPesawat),
      [t('excel.colWildlifeType')]: cleanXlsx(formatExcelSpeciesName(s.jenisWildlife, lang)),
      'Biological Certainty': cleanXlsx(s.wildlifeDetails?.certaintyStatus, 'Unidentified'),
      [t('excel.colQty')]: s.jumlahWildlife,
      [t('excel.colIdent')]: getDomainLabel('identification', s.identifikasi, lang),
      [t('excel.colCond')]: getDomainLabel('animalCondition', s.kondisiWildlife, lang),
      [t('excel.colFlightPhase')]: getDomainLabel('flightPhase', s.fasePenerbangan, lang),
      [t('excel.colImpactedPart')]: cleanXlsx(s.bagianPesawatTerdampak),
      'Kategori Kerusakan': damageCategory,
      'Sumber Konfirmasi': damageCategory !== 'Damage Unknown' ? cleanXlsx(s.damageConfirmationSource) : 'Belum terkonfirmasi',
      'Tanggal Konfirmasi': damageCategory !== 'Damage Unknown' ? cleanXlsx(s.damageConfirmationDate) : '-',
      'Catatan Konfirmasi': damageCategory !== 'Damage Unknown' ? cleanXlsx(s.damageConfirmationNote) : '-',
      [t('excel.colDmgInd')]: getDomainLabel('damageIndication', s.indikasiKerusakan, lang),
      [t('excel.colDmgPart')]: cleanXlsx(s.bagianKerusakan),
      [t('excel.colFlightImpact')]: cleanXlsx(s.dampakPenerbangan),
      'Evidence Register (Item)': (s.evidenceRegister || []).length,
      [t('excel.colInvSpecies')]: cleanXlsx(s.investigasiAwal.spesies),
      [t('excel.colHotspot')]: cleanXlsx(s.investigasiAwal.lokasiHotspot),
      [t('excel.colStatus')]: getDomainLabel('strikeStatus', s.statusLaporan, lang),
      [t('excel.colFollowUp')]: s.tindakLanjut ? t('common.yes') : t('common.no')
    };
  });
  const wsStrike = XLSX.utils.json_to_sheet(strikeData);
  XLSX.utils.book_append_sheet(wb, wsStrike, t('excel.sheetStrike').slice(0, 31));

  // Sheet 4: Pengecekan Kendaraan Operasional
  const vehicleData = vehicles.map((v, idx) => ({
    [t('excel.colNo')]: idx + 1,
    [t('excel.colDocNo')]: v.reportNumber,
    [t('excel.colDayDate')]: formatLocaleDate(v.hariTanggal, lang),
    [t('excel.colShift')]: getShiftDisplay(v.dinas, lang),
    [t('excel.colPlatoon')]: getDomainLabel('platoon', v.pleton, lang),
    [t('excel.colCheckTime')]: formatLocaleTime(v.waktuPengecekan, lang, true),
    [t('excel.colHullNo')]: v.nomorLambung,
    [t('excel.colPlate')]: v.platNomor,
    [t('excel.colMakeModel')]: v.merkModel,
    [t('excel.colOdo')]: v.odometerKM ?? '-',
    [t('excel.colFuel')]:
      v.bbmPersen !== null && v.bbmPersen !== undefined
        ? `${v.bbmPersen}%`
        : getDomainLabel('fuelLevel', v.levelBBM, lang),
    [t('excel.colServiceability')]: getDomainLabel('vehicleServiceability', v.statusKelayakan, lang),
    [t('excel.colRotary')]: getDomainLabel('checkItemStatus', v.lampuRotaryStroboAirside, lang),
    [t('excel.colOil')]: getDomainLabel('checkItemStatus', v.oliMesinCoolant, lang),
    [t('excel.colBrake')]: getDomainLabel('checkItemStatus', v.sistemRemTangan, lang),
    [t('excel.colTires')]: getDomainLabel('checkItemStatus', v.kondisiBanTekanan, lang),
    [t('excel.colHeadlight')]: getDomainLabel('checkItemStatus', v.lampuUtamaJauhDekat, lang),
    [t('excel.colRadio')]: getDomainLabel('checkItemStatus', v.radioAirsideHT, lang),
    [t('excel.colBirdScarer')]: getDomainLabel('checkItemStatus', v.birdScarerSoundMegaphone, lang),
    [t('excel.colLaser')]: getDomainLabel('checkItemStatus', v.laserBirdDisperser, lang),
    [t('excel.colFlare')]: getDomainLabel('checkItemStatus', v.pyroFlareGun, lang),
    [t('excel.colAmmo')]: v.amunisiFlareButir ?? '-',
    [t('excel.colBinocular')]: getDomainLabel('checkItemStatus', v.binokularTeropong, lang),
    [t('excel.colFlashlight')]: getDomainLabel('checkItemStatus', v.senterTaktisSearchlight, lang),
    [t('excel.colApar')]: getDomainLabel('checkItemStatus', v.aparKendaraan, lang),
    [t('excel.colFirstAid')]: getDomainLabel('checkItemStatus', v.kotakP3K, lang),
    [t('excel.colHandOver')]: v.petugasMenyerahkan,
    [t('excel.colReceive')]: v.petugasMenerima,
    [t('excel.colSupLead')]: v.supervisorLead,
    [t('excel.colDmgNotes')]: v.catatanKerusakanKendala || '-',
    [t('excel.colHandoverNotes')]: v.catatanSerahTerima || '-'
  }));
  const wsVehicle = XLSX.utils.json_to_sheet(vehicleData);
  XLSX.utils.book_append_sheet(wb, wsVehicle, t('excel.sheetVehicle').slice(0, 31));

  // Summary sheet
  const paramCol = t('excel.paramCol');
  const valCol = t('excel.valCol');
  const confirmedDamageCount = strikes.filter((s) =>
    isCategoryConsideredDamaging(resolveStrikeDamageCategory(s), DEFAULT_DAMAGING_CATEGORIES)
  ).length;
  const confirmedNoDamageCount = strikes.filter(
    (s) => resolveStrikeDamageCategory(s) === 'No Damage'
  ).length;
  const unknownDamageCount = strikes.filter(
    (s) => resolveStrikeDamageCategory(s) === 'Damage Unknown'
  ).length;

  const summary = [
    { [paramCol]: t('excel.sumUnitName'), [valCol]: t('excel.sumUnitVal') },
    { [paramCol]: t('excel.sumPatrolCount'), [valCol]: patrols.length },
    { [paramCol]: t('excel.sumOccCount'), [valCol]: occurrences.length },
    { [paramCol]: t('excel.sumStrikeCount'), [valCol]: strikes.length },
    { [paramCol]: t('excel.sumVehCount'), [valCol]: vehicles.length },
    { [paramCol]: t('excel.sumTotalPop'), [valCol]: patrols.reduce((acc, p) => acc + p.totalPopulasiTeramati, 0) },
    { [paramCol]: t('excel.sumStrikeDmg'), [valCol]: confirmedDamageCount },
    { [paramCol]: 'Strike No Damage (Terkonfirmasi)', [valCol]: confirmedNoDamageCount },
    { [paramCol]: 'Strike Damage Unknown (Belum Terverifikasi)', [valCol]: unknownDamageCount },
    { [paramCol]: t('excel.sumVehOk'), [valCol]: vehicles.filter((v) => String(v.statusKelayakan).toUpperCase().includes('SERVICEABLE') && !String(v.statusKelayakan).toUpperCase().includes('UNSERVICEABLE') && !String(v.statusKelayakan).toUpperCase().includes('LIMITATION')).length },
    { [paramCol]: t('excel.sumExportDate'), [valCol]: formatLocaleDateTime(new Date(), lang) }
  ];
  if (lang === 'en') {
    summary.push({ [paramCol]: 'Notice', [valCol]: t('common.freeTextOfficialNote') });
  }
  const wsSummary = XLSX.utils.json_to_sheet(summary);
  XLSX.utils.book_append_sheet(wb, wsSummary, t('excel.sheetSummary').slice(0, 31));

  XLSX.writeFile(wb, `${t('excel.allExportFilePrefix')}${new Date().toISOString().slice(0, 10)}.xlsx`);
};

export const buildSinglePatrolWorkbook = (report: PatrolReport, lang: AppLanguage = 'id'): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  const isLegacy = isLegacyPatrolReport(report);
  const zones = resolveZonesForReport(report, getLocalZoneConfig().zones);
  const t = (key: string, params?: Record<string, string | number>) => translateStatic(lang, key, params);
  const indUnit = t('glossary.individualsUnit');

  // Sheet 1: Data Mentah Observasi
  let rawDataRows: Array<Record<string, any>> = [];
  if (isLegacy) {
    rawDataRows = (report.temuanSatwa || []).map((s) => ({
      [t('excel.colDate')]: formatLocaleDate(report.hariTanggal, lang),
      [t('excel.colPlatoon')]: getDomainLabel('platoon', report.pleton, lang),
      [t('excel.colZone')]: formatZoneDisplayName('Tanpa zona (data lama)', lang),
      [t('excel.colSubArea')]: '-',
      [t('excel.colSpecies')]: formatExcelSpeciesName(s.spesies, lang),
      [t('excel.colQty')]: s.jumlah,
      [t('excel.colBehavior')]: '-',
      [t('excel.colNote')]: cleanXlsx(s.keterangan),
      [t('excel.colDurMin')]: 0,
      [t('excel.colPointCount')]: 0
    }));
    if (rawDataRows.length === 0) {
      rawDataRows.push({
        [t('excel.colDate')]: formatLocaleDate(report.hariTanggal, lang),
        [t('excel.colPlatoon')]: getDomainLabel('platoon', report.pleton, lang),
        [t('excel.colZone')]: formatZoneDisplayName('Tanpa zona (data lama)', lang),
        [t('excel.colSubArea')]: '-',
        [t('excel.colSpecies')]: t('common.none'),
        [t('excel.colQty')]: 0,
        [t('excel.colBehavior')]: '-',
        [t('excel.colNote')]: '-',
        [t('excel.colDurMin')]: 0,
        [t('excel.colPointCount')]: 0
      });
    }
  } else {
    const entryMap = new Map((report.zoneEntries || []).map((e) => [e.zoneId, e]));
    const findings = report.zoneFindings || [];
    rawDataRows = findings.map((f) => {
      const zObj = zones.find((z) => z.id === f.zoneId);
      const zEntry = entryMap.get(f.zoneId);
      return {
        [t('excel.colDate')]: formatLocaleDate(report.hariTanggal, lang),
        [t('excel.colPlatoon')]: getDomainLabel('platoon', report.pleton, lang),
        [t('excel.colZone')]: formatZoneDisplayName(zObj ? zObj.nama : `Zona ${f.zoneId}`, lang),
        [t('excel.colSubArea')]: cleanXlsx(f.subAreaNama),
        [t('excel.colSpecies')]: formatExcelSpeciesName(f.speciesNama, lang),
        [t('excel.colQty')]: f.count,
        [t('excel.colBehavior')]: f.behavior ? getDomainLabel('observationBehavior', f.behavior, lang) : '-',
        [t('excel.colNote')]: cleanXlsx(f.note),
        [t('excel.colDurMin')]: zEntry?.durasiMenit || 0,
        [t('excel.colPointCount')]: zEntry?.jumlahTitik || 0
      };
    });
    if (rawDataRows.length === 0) {
      rawDataRows.push({
        [t('excel.colDate')]: formatLocaleDate(report.hariTanggal, lang),
        [t('excel.colPlatoon')]: getDomainLabel('platoon', report.pleton, lang),
        [t('excel.colZone')]: t('excel.allZonesNone'),
        [t('excel.colSubArea')]: '-',
        [t('excel.colSpecies')]: t('common.none'),
        [t('excel.colQty')]: 0,
        [t('excel.colBehavior')]: '-',
        [t('excel.colNote')]: '-',
        [t('excel.colDurMin')]: 0,
        [t('excel.colPointCount')]: 0
      });
    }
  }
  const wsRaw = XLSX.utils.json_to_sheet(rawDataRows);
  XLSX.utils.book_append_sheet(wb, wsRaw, t('excel.sheetRawSingle').slice(0, 31));

  // Sheet 2: Ringkasan
  const catCol = t('excel.singleCat');
  const itemCol = t('excel.singleItem');
  const spreadCol = t('excel.singleSpread');
  const valCol = t('excel.singleVal');

  const summaryRows: Array<Record<string, any>> = [
    { [catCol]: t('excel.catInfo'), [itemCol]: t('excel.colDocNo'), [spreadCol]: report.reportNumber, [valCol]: '' },
    { [catCol]: t('excel.catInfo'), [itemCol]: t('excel.colDayDate'), [spreadCol]: formatLocaleDate(report.hariTanggal, lang), [valCol]: '' },
    {
      [catCol]: t('excel.catInfo'),
      [itemCol]: t('excel.itemPlatoonShift'),
      [spreadCol]: `${getDomainLabel('platoon', report.pleton, lang)} / ${getShiftDisplay(report.dinas, lang)}`,
      [valCol]: ''
    },
    { [catCol]: t('excel.catInfo'), [itemCol]: t('excel.itemPod'), [spreadCol]: report.pod.join(', '), [valCol]: '' },
    { [catCol]: t('excel.catInfo'), [itemCol]: t('excel.colRoute'), [spreadCol]: cleanXlsx(report.rutePatroli), [valCol]: '' },
    {
      [catCol]: t('excel.catInfo'),
      [itemCol]: t('excel.itemZoneConfigVer'),
      [spreadCol]: isLegacy ? formatZoneDisplayName('Tanpa zona (data lama)', lang) : `v${report.zoneConfigVersion || 1}`,
      [valCol]: ''
    }
  ];

  if (!isLegacy) {
    const zoneSummaries = computeZoneSummaries(zones, report.zoneEntries || [], report.zoneFindings || []);
    const speciesRecap = computeSpeciesCrossZoneRecap(zones, report.zoneFindings || []);
    const totalPop = computeTotalPopulasiFromFindings(report.zoneFindings || []);

    zoneSummaries.forEach((zs) => {
      const zoneStatusText =
        zs.status === 'tidak_diamati' && zs.alasan
          ? `${formatZoneStatusLabel(zs.status, lang)} (${getDomainLabel('zoneNotObservedReason', zs.alasan, lang)})`
          : formatZoneStatusLabel(zs.status, lang);
      summaryRows.push({
        [catCol]: t('excel.catZone'),
        [itemCol]: formatZoneDisplayName(zs.zoneName, lang),
        [spreadCol]: zoneStatusText,
        [valCol]: t('excel.zoneDetailSummary', {
          ekor: zs.totalEkor,
          species: zs.speciesCount,
          min: zs.durasiMenit,
          pts: zs.jumlahTitik
        })
      });
    });

    speciesRecap.forEach((sr) => {
      summaryRows.push({
        [catCol]: t('excel.catSpecies'),
        [itemCol]: formatExcelSpeciesName(sr.speciesName, lang),
        [spreadCol]: sr.zoneSpreadText,
        [valCol]: `${sr.totalEkor} ${indUnit}`
      });
    });

    summaryRows.push({
      [catCol]: t('excel.catTotal'),
      [itemCol]: t('excel.itemTotalPop'),
      [spreadCol]: t('excel.autoAllZones'),
      [valCol]: `${totalPop} ${indUnit}`
    });
  } else {
    summaryRows.push({
      [catCol]: t('excel.catTotal'),
      [itemCol]: t('excel.itemTotalPop'),
      [spreadCol]: formatZoneDisplayName('Tanpa zona (data lama)', lang),
      [valCol]: `${report.totalPopulasiTeramati || 0} ${indUnit}`
    });
  }

  summaryRows.push({
    [catCol]: t('excel.catControl'),
    [itemCol]: t('excel.itemTotalLethal'),
    [spreadCol]:
      (report.selectiveLethal?.items || [])
        .map(
          (it) =>
            `${formatExcelSpeciesName(it.spesies, lang)}: ${it.jumlah}${
              it.zoneId ? ` [Z${it.zoneId}${it.subAreaNama ? `-${it.subAreaNama}` : ''}]` : ''
            }`
        )
        .join('; ') || t('common.none'),
    [valCol]: `${report.selectiveLethal?.totalLethal || 0} ${indUnit}`
  });

  if (lang === 'en') {
    summaryRows.push({
      [catCol]: 'NOTE',
      [itemCol]: 'Official Text Rule',
      [spreadCol]: t('common.freeTextOfficialNote'),
      [valCol]: ''
    });
  }

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, t('excel.sheetSummarySingle').slice(0, 31));

  return wb;
};

export const exportSinglePatrolToExcel = (report: PatrolReport, lang: AppLanguage = 'id') => {
  const wb = buildSinglePatrolWorkbook(report, lang);
  XLSX.writeFile(wb, `${report.reportNumber.replace(/\//g, '_')}_WOR.xlsx`);
};

export const buildSingleOccurrenceWorkbook = (
  report: OccurrenceReport,
  lang: AppLanguage = 'id'
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  const rows: Array<Record<string, unknown>> = [
    { Bagian: 'I. Data Kegiatan', Parameter: 'Nomor WHR', Nilai: cleanXlsx(report.reportNumber) },
    { Bagian: 'I. Data Kegiatan', Parameter: 'Hari / Tanggal', Nilai: formatLocaleDate(report.hariTanggal, lang) },
    { Bagian: 'I. Data Kegiatan', Parameter: 'Waktu Kejadian', Nilai: formatLocaleTime(report.waktuKejadian, lang, true) },
    { Bagian: 'I. Data Kegiatan', Parameter: 'Pleton / Dinas / POD', Nilai: cleanXlsx(`${getDomainLabel('platoon', report.pleton, lang)} / ${getShiftDisplay(report.dinas, lang)} / ${report.pod}`) },
    { Bagian: 'I. Data Kegiatan', Parameter: 'Lokasi / Grid / Runway', Nilai: cleanXlsx(`${report.lokasi} (${report.gridLocation || '-'}) - ${report.runwayTaxiwayArea}`) },
    { Bagian: 'I. Data Kegiatan', Parameter: 'Referensi WOR (Opsional)', Nilai: cleanXlsx(report.linkedWorNumber, 'Tidak ditautkan') },
    { Bagian: 'II. Identifikasi Hazard', Parameter: 'Jenis Hazard & Occurrence', Nilai: cleanXlsx(`${report.jenisOccurrence} — ${report.jenisPotensiHazard}`) },
    { Bagian: 'II. Identifikasi Hazard', Parameter: 'Spesies & Jumlah', Nilai: cleanXlsx(`${formatExcelSpeciesName(report.jenisSatwa, lang)} (${report.jumlahSatwa || 0} ekor)`) },
    { Bagian: 'II. Identifikasi Hazard', Parameter: 'Perilaku / Frekuensi / Durasi', Nilai: cleanXlsx(`${report.perilakuSatwa || '-'} | ${report.frekuensiKemunculan || '-'} | ${report.durasiKeberadaan || '-'}`) },
    { Bagian: 'II. Identifikasi Hazard', Parameter: 'Kronologi', Nilai: cleanXlsx(report.kronologi) },
    { Bagian: 'III. Analisis 9 Faktor', Parameter: 'Concentration & Flight Path', Nilai: cleanXlsx(`${report.hazardFactors?.birdWildlifeConcentration || '-'} | ${report.hazardFactors?.flightPathInteraction || '-'}`) },
    { Bagian: 'III. Analisis 9 Faktor', Parameter: 'Runway Exposure & Attractants', Nilai: cleanXlsx(`${report.hazardFactors?.runwayTaxiwayExposure || '-'} | ${report.hazardFactors?.habitatAttractants || '-'}`) },
    { Bagian: 'III. Analisis 9 Faktor', Parameter: 'Feeding / Nesting / Seasonal', Nilai: cleanXlsx(`${report.hazardFactors?.feedingRoostingActivity || '-'} | ${report.hazardFactors?.nestingActivity || '-'} | ${report.hazardFactors?.seasonalEnvironmentalInfluence || '-'}`) },
    { Bagian: 'III. Analisis 9 Faktor', Parameter: 'Drainase & Control Weakness', Nilai: cleanXlsx(`${report.hazardFactors?.drainageWasteVegetation || '-'} | ${report.hazardFactors?.controlFailureWeakness || '-'}`) },
    {
      Bagian: 'IV. Risk Assessment',
      Parameter: 'Inherent Risk',
      Nilai: cleanXlsx(
        report.riskAssessment?.inherentLikelihood && report.riskAssessment?.inherentSeverity
          ? `${report.riskAssessment.inherentLikelihood}${report.riskAssessment.inherentSeverity} (Skor ${report.riskAssessment.inherentScore || 0} - ${report.riskAssessment.inherentTier})`
          : 'INSUFFICIENT DATA'
      )
    },
    {
      Bagian: 'IV. Risk Assessment',
      Parameter: 'Residual Risk',
      Nilai: cleanXlsx(
        report.riskAssessment?.residualLikelihood && report.riskAssessment?.residualSeverity
          ? `${report.riskAssessment.residualLikelihood}${report.riskAssessment.residualSeverity} (Skor ${report.riskAssessment.residualScore || 0} - ${report.riskAssessment.residualTier})`
          : 'INSUFFICIENT DATA'
      )
    },
    { Bagian: 'IV. Risk Assessment', Parameter: 'Verifikasi Efektivitas', Nilai: report.riskAssessment?.mitigationEffectivenessVerified ? cleanXlsx(report.riskAssessment.mitigationEffectivenessEvidence, 'Terverifikasi') : 'Belum terverifikasi' },
    { Bagian: 'V. Eksposur 8 Zona', Parameter: 'Runway / Strip / Taxiway / Apron', Nilai: `${report.operationalExposure?.runway || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.runwayStrip || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.taxiway || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.apron || 'INSUFFICIENT DATA'}` },
    { Bagian: 'V. Eksposur 8 Zona', Parameter: 'Approach / OLS / Migrasi / Traffic', Nilai: `${report.operationalExposure?.approachDeparturePath || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.obstacleLimitationSurface || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.birdMigrationPath || 'INSUFFICIENT DATA'} / ${report.operationalExposure?.aviationActivity || 'INSUFFICIENT DATA'}` },
    { Bagian: 'VI. Evaluasi & Kesimpulan', Parameter: 'Hasil Penanganan', Nilai: cleanXlsx(report.hasilPenanganan) },
    { Bagian: 'VI. Evaluasi & Kesimpulan', Parameter: 'Rencana Monitoring', Nilai: cleanXlsx(report.monitoringPlan) },
    { Bagian: 'VI. Evaluasi & Kesimpulan', Parameter: 'Kesimpulan & Rekomendasi', Nilai: cleanXlsx(report.conclusionAndRecommendations || report.rekomendasiMitigasi.join(' | ')) }
  ];

  if (report.aiGeneratedReport) {
    rows.push({
      Bagian: 'VII. WHR AI Generator',
      Parameter: `Status AI (${report.aiGeneratedReport.statusData})`,
      Nilai: cleanXlsx(report.aiGeneratedReport.sections.ringkasanEksekutif)
    });
  }

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'WHR Ringkasan');

  const planRows = (report.mitigationPlan || []).map((m, idx) => ({
    No: idx + 1,
    Horizon: m.horizon,
    Tindakan: cleanXlsx(m.action),
    Lokasi: cleanXlsx(m.location),
    PIC: cleanXlsx(m.pic),
    Target: cleanXlsx(m.targetDate),
    KPI: cleanXlsx(m.kpi),
    Status: cleanXlsx(m.status)
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(planRows.length > 0 ? planRows : [{ No: '-', Horizon: '-', Tindakan: 'Belum ada item rencana pengendalian', Lokasi: '-', PIC: '-', Target: '-', KPI: '-', Status: '-' }]),
    'Rencana Pengendalian'
  );

  return wb;
};

export const exportSingleOccurrenceToExcel = (report: OccurrenceReport, lang: AppLanguage = 'id') => {
  const wb = buildSingleOccurrenceWorkbook(report, lang);
  XLSX.writeFile(wb, `${report.reportNumber.replace(/\//g, '_')}_WHR.xlsx`);
};

export const buildSingleStrikeWorkbook = (
  report: WildlifeStrikeReport,
  lang: AppLanguage = 'id'
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  const damageCategory = resolveStrikeDamageCategory(report);
  const rows: Array<Record<string, unknown>> = [
    { Bagian: 'I. Data Insiden', Parameter: 'Nomor WSR', Nilai: cleanXlsx(report.reportNumber) },
    { Bagian: 'I. Data Insiden', Parameter: 'Klasifikasi Insiden', Nilai: cleanXlsx(report.incidentClassification, 'Reported Wildlife Strike') },
    { Bagian: 'I. Data Insiden', Parameter: 'Referensi WOR / WHR', Nilai: cleanXlsx(`WOR: ${report.linkedWorNumber || '-'} | WHR: ${report.linkedWhrNumber || '-'}`) },
    { Bagian: 'I. Data Insiden', Parameter: 'Waktu Kejadian', Nilai: `${formatLocaleDate(report.hariTanggal, lang)} ${formatLocaleTime(report.waktuKejadian, lang, true)}` },
    { Bagian: 'I. Data Insiden', Parameter: 'Waktu Penerimaan / Investigasi', Nilai: cleanXlsx(`${report.waktuPenerimaanLaporan || '-'} / ${report.waktuInvestigasi || '-'}`) },
    { Bagian: 'I. Data Insiden', Parameter: 'Pesawat / Maskapai / Flight', Nilai: cleanXlsx(`${report.operatorAirline} (${report.flightNumber}) — ${report.aircraftType} / ${report.registration}`) },
    { Bagian: 'I. Data Insiden', Parameter: 'Lokasi / Runway / Fase', Nilai: cleanXlsx(`${report.lokasi} (${report.runwayTaxiway}) — ${getDomainLabel('flightPhase', report.fasePenerbangan, lang)}`) },
    { Bagian: 'II. Kronologi Sumber', Parameter: 'Kronologi Utama', Nilai: cleanXlsx(report.kronologiStrike) },
    { Bagian: 'II. Kronologi Sumber', Parameter: 'Pilot / ATC / Ground / Eng', Nilai: cleanXlsx(`Pilot: ${report.chronologyBySource?.pilot || '-'} | ATC: ${report.chronologyBySource?.atc || '-'} | GH: ${report.chronologyBySource?.groundHandling || '-'} | Eng: ${report.chronologyBySource?.engineering || '-'}`) },
    { Bagian: 'III. Identifikasi Biologis', Parameter: 'Spesies & Nama Ilmiah', Nilai: cleanXlsx(`${formatExcelSpeciesName(report.jenisWildlife, lang)} (${report.wildlifeDetails?.scientificName || '-'})`) },
    { Bagian: 'III. Identifikasi Biologis', Parameter: 'Certainty & Metode / DNA', Nilai: cleanXlsx(`${report.wildlifeDetails?.certaintyStatus || 'Unidentified'} | ${report.wildlifeDetails?.identificationMethod || '-'} | DNA: ${report.wildlifeDetails?.dnaAnalysisStatus || '-'}`) },
    { Bagian: 'IV. Kerusakan & Dampak', Parameter: 'Kategori Kerusakan Resmi', Nilai: damageCategory },
    { Bagian: 'IV. Kerusakan & Dampak', Parameter: 'Status Dampak Operasional', Nilai: cleanXlsx(report.operationalImpactStatus, 'Unknown') },
    { Bagian: 'IV. Kerusakan & Dampak', Parameter: 'Komponen Terdampak', Nilai: cleanXlsx(`Engine: ${report.damagedComponents?.engineIngestion || '-'} | Windshield: ${report.damagedComponents?.windshield || '-'} | Radome: ${report.damagedComponents?.radome || '-'} | Wing/Fuselage: ${report.damagedComponents?.wingFuselage || '-'} | Landing Gear: ${report.damagedComponents?.landingGear || '-'}`) },
    { Bagian: 'IV. Kerusakan & Dampak', Parameter: 'Inspeksi Teknik & Delay', Nilai: cleanXlsx(`${report.engineeringInspectionRef || '-'} | Delay: ${report.operationalDelayMinutes ?? 0} menit | Cancelled: ${report.operationalCancelled ? 'Ya' : 'Tidak'}`) },
    { Bagian: 'V. Investigasi', Parameter: 'Root Cause / Efektivitas Kontrol', Nilai: cleanXlsx(`${report.investigationAnalysis?.rootCause || report.investigasiAwal?.indikasiPenyebab || '-'} | ${report.investigationAnalysis?.controlEffectiveness || '-'}`) },
    { Bagian: 'V. Investigasi', Parameter: 'Kesimpulan & Rekomendasi', Nilai: cleanXlsx(report.conclusionAndRecommendations || report.rekomendasi) }
  ];

  if (report.aiGeneratedReport) {
    rows.push({
      Bagian: 'VI. WSR AI Generator',
      Parameter: `Status Data (${report.aiGeneratedReport.statusData})`,
      Nilai: cleanXlsx(report.aiGeneratedReport.sections.ringkasanInsiden)
    });
  }

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'WSR Ringkasan');

  const custodyRows = (report.evidenceRegister || []).map((ev, idx) => ({
    No: idx + 1,
    SampleNo: cleanXlsx(ev.sampleNumber),
    JenisEvidence: cleanXlsx(ev.evidenceType),
    WaktuLokasiAmbil: cleanXlsx(`${ev.collectionTime || '-'} @ ${ev.collectionLocation || '-'}`),
    Pengumpul: cleanXlsx(ev.collectorName),
    Penyimpanan: cleanXlsx(ev.storageCondition),
    SerahTerimaLab: cleanXlsx(`${ev.handoverInfo || '-'} -> ${ev.receivingLab || '-'}`),
    HasilUji: cleanXlsx(ev.examResult)
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(custodyRows.length > 0 ? custodyRows : [{ No: '-', SampleNo: 'Belum ada sampel tercatat', JenisEvidence: '-', WaktuLokasiAmbil: '-', Pengumpul: '-', Penyimpanan: '-', SerahTerimaLab: '-', HasilUji: '-' }]),
    'Evidence Custody'
  );

  const capaRows = (report.capaActions || []).map((c, idx) => ({
    No: idx + 1,
    Tipe: c.actionType,
    Horizon: c.horizon,
    Uraian: cleanXlsx(c.description),
    PIC: cleanXlsx(c.pic),
    TargetTanggal: cleanXlsx(c.targetDate),
    Status: cleanXlsx(c.status)
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(capaRows.length > 0 ? capaRows : [{ No: '-', Tipe: '-', Horizon: '-', Uraian: 'Belum ada CAPA terdaftar', PIC: '-', TargetTanggal: '-', Status: '-' }]),
    'CAPA Plan'
  );

  return wb;
};

export const exportSingleStrikeToExcel = (report: WildlifeStrikeReport, lang: AppLanguage = 'id') => {
  const wb = buildSingleStrikeWorkbook(report, lang);
  XLSX.writeFile(wb, `${report.reportNumber.replace(/\//g, '_')}_WSR.xlsx`);
};
