import { Router, Response } from 'express';
import { whmpRiskStore } from '../whmpRiskStore';
import { securityDb } from '../security/securityDb';
import {
  AuthenticatedRequest,
  requireAirportScope,
  requireAuth,
  requireRole
} from '../security/authMiddleware';

export const whmpRouter = Router();

/**
 * GET /api/whmp/config
 * Get matrix configuration, zones 1..6, and likelihood threshold settings
 */
whmpRouter.get(
  '/whmp/config',
  requireAuth,
  requireAirportScope(),
  (_req: AuthenticatedRequest, res: Response) => {
    try {
      const config = whmpRiskStore.getConfig();
      res.json(config);
    } catch (err: any) {
      console.error('Error in GET /api/whmp/config:', err);
      res.status(500).json({ errorCode: 'WHMP_ERROR', error: 'Gagal memuat konfigurasi model risiko WHMP' });
    }
  }
);

/**
 * PUT /api/whmp/thresholds/approve
 * Formal approval of placeholder thresholds (Requires SuperAdmin / AirportAdmin)
 */
whmpRouter.put(
  '/whmp/thresholds/approve',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { remarks, dasarRujukan } = req.body || {};

      const approverName = `${user.fullName} (${user.role})`;
      const updatedConfig = whmpRiskStore.approveThresholds(
        approverName,
        remarks,
        Array.isArray(dasarRujukan) ? dasarRujukan : undefined
      );

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || (req.headers['x-forwarded-for'] as string) || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: 'WHMP_THRESHOLDS_APPROVED',
        entityType: 'RiskConfig',
        entityId: 'thresholds',
        airportId: 'WIII',
        afterValues: { approvedBy: approverName, remarks, dasarRujukanCount: Array.isArray(dasarRujukan) ? dasarRujukan.length : undefined },
        result: 'SUCCESS'
      });

      res.json({
        message: 'Ambang batas frekuensi risiko WHMP berhasil disahkan resmi.',
        config: updatedConfig
      });
    } catch (err: any) {
      console.error('Error in PUT /api/whmp/thresholds/approve:', err);
      res.status(500).json({ errorCode: 'WHMP_ERROR', error: 'Gagal menyetujui ambang batas risiko WHMP' });
    }
  }
);

/**
 * PUT /api/whmp/config/references
 * Attach/update Pustaka Regulasi references on WHMP risk rules (Supervisor / Admin only)
 */
whmpRouter.put(
  '/whmp/config/references',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin', 'DataReviewer'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { dasarRujukan } = req.body || {};
      if (!Array.isArray(dasarRujukan)) {
        return res.status(400).json({ errorCode: 'VALIDATION_REQUIRED', error: 'dasarRujukan harus berupa array.' });
      }
      const updatedConfig = whmpRiskStore.updateLikelihoodReferences(dasarRujukan);

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || (req.headers['x-forwarded-for'] as string) || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: 'WHMP_REFERENCES_UPDATED',
        entityType: 'RiskConfig',
        entityId: 'dasarRujukan',
        airportId: 'WIII',
        afterValues: { count: dasarRujukan.length, titles: dasarRujukan.map((r: any) => r?.judulResmi) },
        result: 'SUCCESS'
      });

      res.json({
        message: 'Dasar rujukan aturan risiko WHMP berhasil disimpan.',
        config: updatedConfig
      });
    } catch (err: any) {
      console.error('Error in PUT /api/whmp/config/references:', err);
      res.status(500).json({ errorCode: 'WHMP_ERROR', error: 'Gagal menyimpan dasar rujukan WHMP' });
    }
  }
);

/**
 * GET /api/whmp/species
 * Get species catalog from WHMP Chapter II
 */
whmpRouter.get(
  '/whmp/species',
  requireAuth,
  requireAirportScope(),
  (_req: AuthenticatedRequest, res: Response) => {
    try {
      const species = whmpRiskStore.getSpeciesCatalog();
      res.json({
        total: species.length,
        species
      });
    } catch (err: any) {
      console.error('Error in GET /api/whmp/species:', err);
      res.status(500).json({ errorCode: 'WHMP_ERROR', error: 'Gagal memuat katalog spesies WHMP' });
    }
  }
);

/**
 * PATCH /api/whmp/species/:id/taxonomy
 * Update taxonomic review status (Supervisor / Admin only)
 */
whmpRouter.patch(
  '/whmp/species/:id/taxonomy',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin', 'DataReviewer'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { status, correctedName, notes } = req.body || {};

      if (!status || !['Needs taxonomic review', 'Verified'].includes(status)) {
        return res.status(400).json({ errorCode: 'VALIDATION_REQUIRED', error: 'Status taksonomi harus "Needs taxonomic review" atau "Verified"' });
      }

      const updated = whmpRiskStore.updateTaxonomicStatus(id, status, correctedName, notes);
      if (!updated) {
        return res.status(404).json({ errorCode: 'NOT_FOUND', error: 'Spesies tidak ditemukan' });
      }

      const user = req.user!;
      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || (req.headers['x-forwarded-for'] as string) || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: 'WHMP_SPECIES_TAXONOMY_UPDATED',
        entityType: 'WHMPSpecies',
        entityId: id,
        airportId: 'WIII',
        afterValues: { status, correctedName, notes },
        result: 'SUCCESS'
      });

      res.json({
        message: 'Status verifikasi taksonomi berhasil diperbarui',
        species: updated
      });
    } catch (err: any) {
      console.error('Error in PATCH /api/whmp/species/:id/taxonomy:', err);
      res.status(500).json({ error: 'Gagal memperbarui status taksonomi' });
    }
  }
);

/**
 * GET /api/whmp/proposed-species
 * List proposed species (outside the 60)
 */
whmpRouter.get(
  '/whmp/proposed-species',
  requireAuth,
  requireAirportScope(),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      let list = whmpRiskStore.getProposedSpecies();
      // Petugas only sees their own proposals (or non-test production proposals they submitted)
      if (user.role === 'WildlifeOfficer') {
        list = list.filter((item) => item.proposed_by_user_id === user.id);
      }
      res.json({
        total: list.length,
        proposedSpecies: list
      });
    } catch (err: any) {
      console.error('Error in GET /api/whmp/proposed-species:', err);
      res.status(500).json({ errorCode: 'WHMP_ERROR', error: 'Gagal memuat daftar usulan spesies baru' });
    }
  }
);

/**
 * POST /api/whmp/proposed-species
 * Submit a proposed species outside the 60 (including non-birds)
 */
whmpRouter.post(
  '/whmp/proposed-species',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin', 'DataReviewer', 'WildlifeOfficer'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const {
        common_name_id,
        common_name_en,
        proposed_latin_name,
        group,
        proposed_severity,
        severity_justification,
        estimated_likelihood,
        first_observed_date,
        first_observed_zone_id,
        first_observed_location_desc,
        estimated_population,
        photo_url
      } = req.body || {};

      if (!common_name_id || !proposed_latin_name || !group || !proposed_severity || !estimated_likelihood) {
        return res.status(400).json({
          errorCode: 'VALIDATION_REQUIRED',
          error: 'Nama Indonesia, nama latin usulan, kelompok satwa, tingkat keparahan (1..5), dan perkiraan frekuensi (A..E) wajib diisi.'
        });
      }

      const proposedByName = `${user.fullName} (${user.role})`;
      const proposedByUserId = user.id;

      const newEntry = whmpRiskStore.addProposedSpecies({
        common_name_id: String(common_name_id).trim(),
        common_name_en: String(common_name_en || common_name_id).trim(),
        proposed_latin_name: String(proposed_latin_name).trim(),
        group,
        proposed_severity: Number(proposed_severity) as any,
        severity_justification: severity_justification || 'Satwa baru teramati di area patroli WHU CGK.',
        estimated_likelihood,
        first_observed_date: first_observed_date || new Date().toISOString().slice(0, 10),
        first_observed_zone_id: first_observed_zone_id || 'zone-1',
        first_observed_location_desc,
        estimated_population: Number(estimated_population) || 1,
        photo_url,
        proposed_by_name: proposedByName,
        proposed_by_user_id: proposedByUserId
      });

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || (req.headers['x-forwarded-for'] as string) || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: 'WHMP_PROPOSED_SPECIES_SUBMITTED',
        entityType: 'ProposedSpecies',
        entityId: newEntry.id,
        airportId: 'WIII',
        afterValues: { common_name_id, proposed_latin_name, group },
        result: 'SUCCESS'
      });

      res.status(201).json({
        message: 'Usulan spesies baru berhasil didaftarkan dan menunggu peninjauan supervisor.',
        proposedSpecies: newEntry
      });
    } catch (err: any) {
      console.error('Error in POST /api/whmp/proposed-species:', err);
      res.status(500).json({ error: 'Gagal mendaftarkan usulan spesies baru' });
    }
  }
);

/**
 * PATCH /api/whmp/proposed-species/:id/review
 * Review (APPROVE, REJECT, UNDER_REVIEW) proposed species (Supervisor / Admin only)
 */
whmpRouter.patch(
  '/whmp/proposed-species/:id/review',
  requireAuth,
  requireAirportScope(),
  requireRole('SuperAdmin', 'AirportAdmin', 'DataReviewer'),
  (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = req.user!;
      const { id } = req.params;
      const { action, review_notes } = req.body || {};

      if (!['APPROVE', 'REJECT', 'UNDER_REVIEW'].includes(action)) {
        return res.status(400).json({ errorCode: 'VALIDATION_REQUIRED', error: 'Tindakan harus APPROVE, REJECT, atau UNDER_REVIEW' });
      }

      const reviewerName = `${user.fullName} (${user.role})`;
      const reviewerUserId = user.id;

      const result = whmpRiskStore.reviewProposedSpecies(
        id,
        action,
        reviewerName,
        reviewerUserId,
        review_notes
      );

      if (!result) {
        return res.status(404).json({ errorCode: 'NOT_FOUND', error: 'Usulan spesies tidak ditemukan' });
      }

      securityDb.appendAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorIp: req.ip || (req.headers['x-forwarded-for'] as string) || '127.0.0.1',
        userAgent: (req.headers['user-agent'] as string) || 'WHMS-Client',
        action: `WHMP_PROPOSED_SPECIES_${action}`,
        entityType: 'ProposedSpecies',
        entityId: id,
        airportId: 'WIII',
        afterValues: {
          action,
          review_notes,
          addedToCatalog: result.addedToCatalog ? result.addedToCatalog.id : ''
        },
        result: 'SUCCESS'
      });

      res.json({
        message:
          action === 'APPROVE'
            ? 'Spesies baru disetujui dan telah dimasukkan ke dalam katalog aktif WHMP!'
            : `Status usulan berhasil diperbarui menjadi ${action}.`,
        proposed: result.proposed,
        addedToCatalog: result.addedToCatalog
      });
    } catch (err: any) {
      console.error('Error in PATCH /api/whmp/proposed-species/:id/review:', err);
      res.status(500).json({ error: 'Gagal memperbarui ulasan spesies' });
    }
  }
);
