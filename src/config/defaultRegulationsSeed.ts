import type { RegulationDoc } from '../types/regulations';

const SEED_TIMESTAMP = '2026-01-01T00:00:00.000Z';

function buildSeedEntry(
  partial: Omit<
    RegulationDoc,
    | 'status'
    | 'diverifikasiOleh'
    | 'tanggalVerifikasi'
    | 'berkasPdf'
    | 'hashBerkas'
    | 'pengunggah'
    | 'textStatus'
    | 'textQuality'
    | 'totalPages'
    | 'totalChunks'
    | 'revisionHistory'
    | 'createdAt'
    | 'updatedAt'
  >
): RegulationDoc {
  return {
    ...partial,
    status: 'Perlu dicek',
    diverifikasiOleh: '',
    tanggalVerifikasi: '',
    berkasPdf: null,
    hashBerkas: '',
    pengunggah: '',
    textStatus: 'Belum diunggah',
    textQuality: 'Belum ada teks',
    totalPages: 0,
    totalChunks: 0,
    revisionHistory: [
      {
        id: `rev-seed-${partial.id}`,
        editedAt: SEED_TIMESTAMP,
        editedBy: 'Sistem Inisialisasi',
        editedByEmail: 'system@whu.local',
        action: 'SEED',
        summary: 'Entri awal katalog Pustaka Regulasi (status Perlu dicek, belum diverifikasi).'
      }
    ],
    createdAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
    updatedBy: 'Sistem Inisialisasi'
  };
}

/**
 * Daftar awal Pustaka Regulasi WHU CGK/WIII.
 * Seluruh entri awal dibuat dengan status "Perlu dicek" dan kolom verifikasi kosong
 * sampai Administrator mengunggah berkas resmi dan melakukan verifikasi.
 */
export const DEFAULT_REGULATIONS_SEED: RegulationDoc[] = [
  // =========================================================================
  // INTERNASIONAL (Berlisensi — tidak diunduh bebas, ringkasan & kutipan singkat)
  // =========================================================================
  buildSeedEntry({
    id: 'reg-icao-annex-14-vol1',
    jenis: 'Internasional',
    judulResmi: 'ICAO Annex 14, Volume I — Aerodrome Design and Operations',
    nomor: 'Annex 14 Vol. I',
    tahun: '2022',
    edisiAmandemen: '[ISI] Ninth Edition (July 2022) / Amendment terkini — verifikasi Administrator',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WOR', 'WHR', 'WSR', 'Zona', 'KKOP', 'umum'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Dokumen berlisensi ICAO. Unggah salinan resmi internal untuk pengindeksan teks per halaman.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-doc-9137-p3-ed5',
    jenis: 'Internasional',
    judulResmi: 'ICAO Doc 9137, Airport Services Manual, Part 3 — Wildlife Hazard Management',
    nomor: 'Doc 9137 Part 3',
    tahun: '2020',
    edisiAmandemen: 'Fifth Edition (2020)',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WOR', 'WHR', 'WSR', 'Strike Rate', 'Zona', 'SOP', 'umum'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Edisi terbaru yang menggantikan Fourth Edition (2012). Dokumen berlisensi ICAO.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-doc-9137-p3-ed4',
    jenis: 'Internasional',
    judulResmi: 'ICAO Doc 9137, Airport Services Manual, Part 3 — Wildlife Control and Reduction',
    nomor: 'Doc 9137 Part 3 (Ed. 4)',
    tahun: '2012',
    edisiAmandemen: 'Fourth Edition (2012) — Tandai Digantikan',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WOR', 'WHR', 'WSR', 'SOP', 'umum'],
    digantikanOleh: 'ICAO Doc 9137, Airport Services Manual, Part 3 — Wildlife Hazard Management (Fifth Edition, 2020)',
    digantikanOlehId: 'reg-icao-doc-9137-p3-ed5',
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: 'Tandai Digantikan oleh Fifth Edition (2020). Status awal Perlu dicek hingga Administrator mengonfirmasi status Dicabut/Diubah.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-doc-9332-ibis',
    jenis: 'Internasional',
    judulResmi: 'ICAO Doc 9332 — Manual on the ICAO Bird Strike Information System (IBIS)',
    nomor: 'Doc 9332',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Edisi & tahun berlaku — verifikasi Administrator',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WSR', 'Strike Rate', 'umum'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Dokumen berlisensi ICAO.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-doc-9981-pans',
    jenis: 'Internasional',
    judulResmi: 'ICAO Doc 9981 — Procedures for Air Navigation Services (PANS) — Aerodromes',
    nomor: 'Doc 9981',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Edisi & amandemen terkini — verifikasi Administrator',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WOR', 'WHR', 'Zona', 'KKOP', 'umum'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Dokumen berlisensi ICAO.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-doc-9859-smm',
    jenis: 'Internasional',
    judulResmi: 'ICAO Doc 9859 — Safety Management Manual (SMM)',
    nomor: 'Doc 9859',
    tahun: '2018',
    edisiAmandemen: '[ISI] Fourth Edition (2018) / edisi berlaku',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WHR', 'WSR', 'SOP', 'umum'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Dokumen berlisensi ICAO untuk kerangka SMS & matriks risiko keselamatan.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-aci-wildlife-handbook',
    jenis: 'Internasional',
    judulResmi: 'ACI Wildlife Hazard Management Handbook',
    nomor: 'ACI WHM Handbook',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Edisi & tahun publikasi teknis ACI',
    penerbit: 'Airports Council International (ACI)',
    relevansi: ['WOR', 'WHR', 'WSR', 'SOP', 'umum'],
    tautanSumberResmi: 'https://aci.aero/',
    catatan: '[ISI] Publikasi teknis berlisensi ACI.',
    isLicensedDoc: true
  }),
  buildSeedEntry({
    id: 'reg-icao-ibis-electronic-reporting',
    jenis: 'Internasional',
    judulResmi: 'IBIS Electronic Reporting — Pedoman Pengkodean Strike dan Identifikasi Spesies',
    nomor: 'IBIS-ER Guide',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Edisi dan halaman bila diunggah',
    penerbit: 'International Civil Aviation Organization (ICAO)',
    relevansi: ['WSR', 'Strike Rate'],
    tautanSumberResmi: 'https://www.icao.int/',
    catatan: '[ISI] Panduan teknis berlisensi pengisian dan pengkodean pelaporan IBIS.',
    isLicensedDoc: true
  }),

  // =========================================================================
  // NASIONAL
  // =========================================================================
  buildSeedEntry({
    id: 'reg-uu-1-2009-penerbangan',
    jenis: 'Nasional',
    judulResmi: 'Undang-Undang Nomor 1 Tahun 2009 tentang Penerbangan',
    nomor: 'UU No. 1 Tahun 2009',
    tahun: '2009',
    edisiAmandemen: 'Naskah asli (periksa perubahan UU Cipta Kerja apabila relevan [ISI])',
    penerbit: 'Pemerintah Republik Indonesia',
    relevansi: ['WHR', 'WSR', 'KKOP', 'umum'],
    tautanSumberResmi: 'https://peraturan.bpk.go.id/',
    catatan: '[ISI] Verifikasi pasal keselamatan penerbangan dan KKOP setelah PDF resmi diunggah.'
  }),
  buildSeedEntry({
    id: 'reg-pp-40-2012-lingkungan-bandara',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Pemerintah Nomor 40 Tahun 2012 tentang Pembangunan dan Pelestarian Lingkungan Hidup Bandar Udara',
    nomor: 'PP No. 40 Tahun 2012',
    tahun: '2012',
    edisiAmandemen: 'Naskah resmi Pemerintah RI',
    penerbit: 'Pemerintah Republik Indonesia',
    relevansi: ['WOR', 'WHR', 'Zona', 'umum'],
    tautanSumberResmi: 'https://peraturan.bpk.go.id/',
    catatan: '[ISI] Periksa ketentuan pengelolaan habitat dan tata guna lahan sekitar bandar udara.'
  }),
  buildSeedEntry({
    id: 'reg-pm-pkps-139-casr-139',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Menteri Perhubungan tentang PKPS Bagian 139 (CASR Part 139) — Bandar Udara',
    nomor: 'PM / PKPS 139 [ISI]',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Termasuk peraturan perubahan terbaru',
    penerbit: 'Kementerian Perhubungan Republik Indonesia',
    relevansi: ['WOR', 'WHR', 'WSR', 'Zona', 'KKOP', 'SOP', 'umum'],
    tautanSumberResmi: 'https://jdih.dephub.go.id/',
    catatan: '[ISI] Lengkapi nomor PM dan amandemen terbaru yang berlaku sebelum diverifikasi.'
  }),
  buildSeedEntry({
    id: 'reg-dirjen-kp-326-2019-mos-139',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Dirjen Perhubungan Udara Nomor KP 326 Tahun 2019 tentang Standar Teknis dan Operasi PKPS Bagian 139 Volume I (MOS CASR Part 139 Vol. I)',
    nomor: 'KP 326 Tahun 2019',
    tahun: '2019',
    edisiAmandemen: '[ISI] Periksa apakah terdapat perubahan/amandemen terbaru',
    penerbit: 'Direktorat Jenderal Perhubungan Udara — Kemenhub RI',
    relevansi: ['WOR', 'WHR', 'WSR', 'Zona', 'KKOP', 'SOP'],
    tautanSumberResmi: 'https://hubud.dephub.go.id/',
    catatan: '[ISI] Unggah berkas PDF resmi untuk mengaktifkan sitasi bab/pasal/halaman.'
  }),
  buildSeedEntry({
    id: 'reg-dirjen-pedoman-whm-bandara',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Dirjen Perhubungan Udara tentang Pedoman Wildlife Hazard Management di Bandar Udara',
    nomor: '[ISI] Nomor & Tahun',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Isi nomor dan tahun peraturan resmi yang berlaku',
    penerbit: 'Direktorat Jenderal Perhubungan Udara — Kemenhub RI',
    relevansi: ['WOR', 'WHR', 'WSR', 'Strike Rate', 'Zona', 'SOP'],
    tautanSumberResmi: 'https://hubud.dephub.go.id/',
    catatan: '[ISI] Isi nomor dan tahun peraturan sebelum mengunggah dokumen.'
  }),
  buildSeedEntry({
    id: 'reg-kemenhub-kkop-cgk',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Menteri Perhubungan atau Dirjen Perhubungan Udara terkait Kawasan Keselamatan Operasi Penerbangan (KKOP)',
    nomor: '[ISI] Nomor KKOP CGK',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Isi nomor penetapan KKOP yang berlaku untuk CGK/WIII',
    penerbit: 'Kementerian Perhubungan / Ditjen Hubud RI',
    relevansi: ['KKOP', 'Zona', 'WHR'],
    tautanSumberResmi: 'https://jdih.dephub.go.id/',
    catatan: '[ISI] Isi nomor keputusan/peraturan KKOP resmi Bandara Soekarno-Hatta (CGK).'
  }),
  buildSeedEntry({
    id: 'reg-uu-32-2024-konservasi',
    jenis: 'Nasional',
    judulResmi: 'Undang-Undang Nomor 32 Tahun 2024 tentang Perubahan atas UU Nomor 5 Tahun 1990 tentang Konservasi Sumber Daya Alam Hayati dan Ekosistemnya',
    nomor: 'UU No. 32 Tahun 2024',
    tahun: '2024',
    edisiAmandemen: 'Perubahan atas UU No. 5 Tahun 1990',
    penerbit: 'Pemerintah Republik Indonesia',
    relevansi: ['WOR', 'WHR', 'SOP', 'umum'],
    tautanSumberResmi: 'https://peraturan.bpk.go.id/',
    catatan: 'Rujukan status perlindungan satwa liar saat evaluasi metode pengendalian di lapangan.'
  }),
  buildSeedEntry({
    id: 'reg-pp-7-1999-pengawetan-satwa',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Pemerintah Nomor 7 Tahun 1999 tentang Pengawetan Jenis Tumbuhan dan Satwa',
    nomor: 'PP No. 7 Tahun 1999',
    tahun: '1999',
    edisiAmandemen: 'Naskah resmi Pemerintah RI (periksa keterkaitan lampiran terbaru [ISI])',
    penerbit: 'Pemerintah Republik Indonesia',
    relevansi: ['WOR', 'SOP', 'umum'],
    tautanSumberResmi: 'https://peraturan.bpk.go.id/',
    catatan: 'Rujukan dasar penentuan jenis satwa dilindungi sebelum tindakan pengendalian selektif.'
  }),
  buildSeedEntry({
    id: 'reg-permen-lhk-p106-2018-satwa-dilindungi',
    jenis: 'Nasional',
    judulResmi: 'Peraturan Menteri LHK Nomor P.106/MENLHK/SETJEN/KUM.1/12/2018 tentang Jenis Tumbuhan dan Satwa yang Dilindungi',
    nomor: 'Permen LHK P.106/2018',
    tahun: '2018',
    edisiAmandemen: '[ISI] Perubahan kedua atas Permen LHK P.20/2018 — periksa perubahan terbaru',
    penerbit: 'Kementerian Lingkungan Hidup dan Kehutanan RI',
    relevansi: ['WOR', 'SOP', 'umum'],
    tautanSumberResmi: 'https://jdih.menlhk.go.id/',
    catatan: '[ISI] Periksa apakah terdapat perubahan terbaru daftar satwa dilindungi sebelum verifikasi.'
  }),
  buildSeedEntry({
    id: 'reg-knkt-mor-keselamatan-penerbangan',
    jenis: 'Nasional',
    judulResmi: 'Peraturan terkait Pelaporan Kejadian Keselamatan Penerbangan / KNKT / Mandatory Occurrence Reporting (MOR)',
    nomor: '[ISI] Nomor Terbaru',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Isi nomor peraturan CASR Part 139 / KNKT / MOR terbaru',
    penerbit: 'Kementerian Perhubungan RI / KNKT',
    relevansi: ['WHR', 'WSR', 'SOP'],
    tautanSumberResmi: 'https://knkt.go.id/',
    catatan: '[ISI] Isi nomor dan tahun peraturan pelaporan wajib yang berlaku.'
  }),

  // =========================================================================
  // INTERNAL
  // =========================================================================
  buildSeedEntry({
    id: 'reg-internal-whmp-cgk',
    jenis: 'Internal',
    judulResmi: 'WHMP — Wildlife Hazard Management Plan Bandar Udara Internasional Soekarno-Hatta (CGK)',
    nomor: '[ISI] Nomor Dokumen WHMP CGK',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Versi dan tanggal berlaku resmi',
    penerbit: 'PT Angkasa Pura Indonesia — Bandara Soekarno-Hatta (CGK)',
    relevansi: ['WOR', 'WHR', 'WSR', 'Strike Rate', 'Zona', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Isi versi, tanggal efektif, dan unggah dokumen WHMP CGK resmi.'
  }),
  buildSeedEntry({
    id: 'reg-internal-aerodrome-manual-cgk',
    jenis: 'Internal',
    judulResmi: 'Aerodrome Manual Bandar Udara Internasional Soekarno-Hatta (CGK) — Bagian Wildlife Hazard & Inspeksi Area Pergerakan',
    nomor: '[ISI] Nomor Aerodrome Manual CGK',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Edisi / Amandemen berlaku',
    penerbit: 'PT Angkasa Pura Indonesia — Bandara Soekarno-Hatta (CGK)',
    relevansi: ['WOR', 'WHR', 'WSR', 'Zona', 'KKOP', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Unggah bagian terkait wildlife hazard management dan inspeksi pergerakan pesawat.'
  }),
  buildSeedEntry({
    id: 'reg-internal-sop-wor-patroli',
    jenis: 'Internal',
    judulResmi: 'SOP Unit Wildlife Hazard ARFF — Patroli & Inspeksi (WOR)',
    nomor: '[ISI] Nomor SOP WOR',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Revisi dan tanggal efektif',
    penerbit: 'ARFF Division — Unit Wildlife Hazard CGK',
    relevansi: ['WOR', 'Zona', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Lengkapi nomor SOP resmi dan unggah dokumen PDF.'
  }),
  buildSeedEntry({
    id: 'reg-internal-sop-whr-hazard',
    jenis: 'Internal',
    judulResmi: 'SOP Unit Wildlife Hazard ARFF — Penanganan Hazard (WHR)',
    nomor: '[ISI] Nomor SOP WHR',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Revisi dan tanggal efektif',
    penerbit: 'ARFF Division — Unit Wildlife Hazard CGK',
    relevansi: ['WHR', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Lengkapi nomor SOP resmi dan unggah dokumen PDF.'
  }),
  buildSeedEntry({
    id: 'reg-internal-sop-wsr-strike',
    jenis: 'Internal',
    judulResmi: 'SOP Unit Wildlife Hazard ARFF — Investigasi Strike (WSR)',
    nomor: '[ISI] Nomor SOP WSR',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Revisi dan tanggal efektif',
    penerbit: 'ARFF Division — Unit Wildlife Hazard CGK',
    relevansi: ['WSR', 'Strike Rate', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Lengkapi nomor SOP resmi dan unggah dokumen PDF.'
  }),
  buildSeedEntry({
    id: 'reg-internal-sop-pengendalian-dispersal',
    jenis: 'Internal',
    judulResmi: 'SOP Unit Wildlife Hazard ARFF — Pengendalian Populasi / Dispersal',
    nomor: '[ISI] Nomor SOP Pengendalian',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Revisi dan tanggal efektif',
    penerbit: 'ARFF Division — Unit Wildlife Hazard CGK',
    relevansi: ['WOR', 'WHR', 'SOP'],
    tautanSumberResmi: '',
    catatan: '[ISI] Lengkapi nomor SOP resmi dan unggah dokumen PDF.'
  }),
  buildSeedEntry({
    id: 'reg-internal-sk-ambang-strike-rate',
    jenis: 'Internal',
    judulResmi: 'SK atau Keputusan Manajemen tentang Ambang Batas, Target Strike Rate, dan Pelaporan Internal CGK',
    nomor: '[ISI] Nomor SK Manajemen',
    tahun: '[ISI]',
    edisiAmandemen: '[ISI] Tanggal penetapan & periode berlaku',
    penerbit: 'PT Angkasa Pura Indonesia — CGK',
    relevansi: ['Strike Rate', 'WSR', 'WHR'],
    tautanSumberResmi: '',
    catatan: '[ISI] Unggah SK Manajemen terkait penetapan ambang strike rate dan target internal CGK.'
  })
];

export function cloneDefaultRegulationsSeed(): RegulationDoc[] {
  return DEFAULT_REGULATIONS_SEED.map((doc) => ({
    ...doc,
    relevansi: [...doc.relevansi],
    revisionHistory: doc.revisionHistory ? doc.revisionHistory.map((r) => ({ ...r })) : []
  }));
}
