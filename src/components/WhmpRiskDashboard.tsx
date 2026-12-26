import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Info,
  Search,
  Filter,
  Plus,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  ExternalLink,
  MapPin,
  Flame,
  Check,
  X,
  FileCheck,
  Clock,
  Layers,
  ArrowRight,
  HelpCircle,
  AlertOctagon,
  Eye,
  Sliders,
  ChevronRight,
  BookOpen
} from 'lucide-react';
import {
  LikelihoodLetter,
  SeverityLevel,
  RiskTier,
  WHMPSpecies,
  WHMPZone,
  LikelihoodComputationConfig,
  ProposedSpecies,
  SpeciesActualComparison
} from '../types/whmpRisk';
import {
  WHMP_LIKELIHOOD_SCALE,
  WHMP_SEVERITY_SCALE,
  WHMP_RISK_MATRIX,
  WHMP_ZONES,
  WHMP_LIKELIHOOD_CONFIG,
  WHMP_60_SPECIES
} from '../config/whmpRiskConfig';
import {
  lookupRisk,
  calculateSpeciesComparison,
  evaluateSpeciesDiscrepancy,
  getZoneById
} from '../utils/whmpRiskCalculator';
import { useAuth } from '../context/AuthContext';
import { authFetch, isJsonApiResponse } from '../utils/apiClient';
import { useI18n } from '../i18n/I18nContext';
import {
  formatSpeciesDisplay,
  formatZoneDisplayName,
  getDomainLabel,
  matchesSpeciesQuery,
  SpeciesDisplayInput
} from '../i18n/domainCodes';
import { formatLocaleNumber } from '../utils/i18nFormat';
import type { RegulationDoc, SelectedRegulationRef } from '../types/regulations';
import { RegulationRefSelector } from './regulations/RegulationRefSelector';

interface WhmpRiskDashboardProps {
  patrols: any[];
  occurrences: any[];
  strikes: any[];
  onOpenReportForm?: (type: 'patrol' | 'occurrence' | 'strike') => void;
  regulations?: RegulationDoc[];
  staleVerificationMonths?: number;
  onOpenRegulationDetail?: (regId: string) => void;
}

export const WhmpRiskDashboard: React.FC<WhmpRiskDashboardProps> = ({
  patrols,
  occurrences,
  strikes,
  regulations = [],
  staleVerificationMonths = 12,
  onOpenRegulationDetail
}) => {
  const { user, isSuperAdmin, isAirportAdmin, isSupervisor, hasPerm } = useAuth();
  const { lang, t, translateError, speciesOverrides } = useI18n();
  const canEditRiskRules = isSuperAdmin || isAirportAdmin || isSupervisor || hasPerm('RiskRules.Edit');

  // Sub-navigation tabs
  const [activeSubTab, setActiveSubTab] = useState<'comparison' | 'matrix' | 'zones' | 'proposed'>('comparison');

  // Configuration and species state
  const [speciesCatalog, setSpeciesCatalog] = useState<WHMPSpecies[]>(WHMP_60_SPECIES);
  const [likelihoodConfig, setLikelihoodConfig] = useState<LikelihoodComputationConfig>(WHMP_LIKELIHOOD_CONFIG);
  const [proposedSpeciesList, setProposedSpeciesList] = useState<ProposedSpecies[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Selected cell for interactive matrix inspector
  const [selectedCell, setSelectedCell] = useState<{ likelihood: LikelihoodLetter; severity: SeverityLevel } | null>({
    likelihood: 'E',
    severity: 3
  });

  // Filters for Comparison tab
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [taxonomicFilter, setTaxonomicFilter] = useState<string>('all');
  const [varianceFilter, setVarianceFilter] = useState<string>('all');

  // Modals & Drawers
  const [isProposedModalOpen, setIsProposedModalOpen] = useState<boolean>(false);
  const [isTaxonomyModalOpen, setIsTaxonomyModalOpen] = useState<boolean>(false);
  const [selectedSpeciesForTaxonomy, setSelectedSpeciesForTaxonomy] = useState<WHMPSpecies | null>(null);
  const [taxonomyCorrectedName, setTaxonomyCorrectedName] = useState<string>('');
  const [taxonomyNotes, setTaxonomyNotes] = useState<string>('');
  const [taxonomyStatusChoice, setTaxonomyStatusChoice] = useState<'Needs taxonomic review' | 'Verified'>('Verified');

  // New Proposed Species form state
  const [newCommonId, setNewCommonId] = useState('');
  const [newCommonEn, setNewCommonEn] = useState('');
  const [newLatin, setNewLatin] = useState('');
  const [newGroup, setNewGroup] = useState<'Burung (Aves)' | 'Mamalia' | 'Reptil' | 'Amfibi' | 'Lainnya'>('Burung (Aves)');
  const [newSeverity, setNewSeverity] = useState<SeverityLevel>(2);
  const [newLikelihood, setNewLikelihood] = useState<LikelihoodLetter>('B');
  const [newJustification, setNewJustification] = useState('');
  const [newZoneId, setNewZoneId] = useState('zone-1');
  const [newLocationDesc, setNewLocationDesc] = useState('');
  const [newPopulation, setNewPopulation] = useState(1);

  // Approval remarks for placeholder thresholds
  const [isApproveThresholdModalOpen, setIsApproveThresholdModalOpen] = useState(false);
  const [thresholdApprovalRemarks, setThresholdApprovalRemarks] = useState('');
  const [isSavingRuleRefs, setIsSavingRuleRefs] = useState(false);

  // Flash notification toast helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Fetch live config, species, and proposed species from API
  const fetchWhmpData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      // 1. Config
      const confRes = await authFetch('/api/whmp/config');
      if (confRes.ok && isJsonApiResponse(confRes)) {
        const confData = await confRes.json();
        if (confData.likelihoodConfig) {
          setLikelihoodConfig(confData.likelihoodConfig);
        }
      }

      // 2. Species Catalog
      const spRes = await authFetch('/api/whmp/species');
      if (spRes.ok && isJsonApiResponse(spRes)) {
        const spData = await spRes.json();
        if (Array.isArray(spData.species)) {
          setSpeciesCatalog(spData.species);
        }
      }

      // 3. Proposed Species
      const propRes = await authFetch('/api/whmp/proposed-species');
      if (propRes.ok && isJsonApiResponse(propRes)) {
        const propData = await propRes.json();
        if (Array.isArray(propData.proposedSpecies)) {
          setProposedSpeciesList(propData.proposedSpecies);
        }
      }
    } catch (err: any) {
      console.warn('API error, using cached WHMP dataset:', err);
      if (err?.message) showToast(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchWhmpData();
  }, [user?.id]);

  // Compute "WHMP vs Actual" comparisons across the entire species catalog
  const speciesComparisons = useMemo<SpeciesActualComparison[]>(() => {
    return speciesCatalog.map(sp => {
      return calculateSpeciesComparison(sp, patrols, occurrences, strikes, likelihoodConfig);
    });
  }, [speciesCatalog, patrols, occurrences, strikes, likelihoodConfig]);

  const toBab2SpeciesInput = (sp: WHMPSpecies): SpeciesDisplayInput => ({
    id: sp.id,
    common_name_id: sp.common_name_id,
    latin_name_as_written: sp.latin_name_as_written,
    latin_name_corrected: sp.latin_name_corrected,
    nama_inggris: (sp as any).nama_inggris,
  });

  const getGroupDisplay = (group: string): string => {
    switch (group) {
      case 'Burung (Aves)':
        return t('whmp.groupBirds');
      case 'Mamalia':
        return lang === 'en' ? 'Mammals' : 'Mamalia';
      case 'Reptil':
        return lang === 'en' ? 'Reptiles' : 'Reptil';
      case 'Amfibi':
        return t('whmp.groupAmphibians');
      case 'Lainnya':
        return t('whmp.groupOther');
      default:
        return group;
    }
  };

  // Filtered comparison results
  const filteredComparisons = useMemo(() => {
    return speciesComparisons.filter(item => {
      const sp = item.species;
      // Search across local name, latin name, and admin-configured English name only
      if (searchQuery.trim()) {
        if (!matchesSpeciesQuery(toBab2SpeciesInput(sp), searchQuery, speciesOverrides)) {
          return false;
        }
      }
      // Tier filter
      if (tierFilter !== 'all' && sp.risk_tier !== tierFilter) {
        return false;
      }
      // Group filter
      if (groupFilter !== 'all' && sp.group !== groupFilter) {
        return false;
      }
      // Taxonomic filter
      if (taxonomicFilter !== 'all' && sp.taxonomic_status !== taxonomicFilter) {
        return false;
      }
      // Variance filter
      if (varianceFilter !== 'all' && item.variance_tier !== varianceFilter) {
        return false;
      }
      return true;
    });
  }, [speciesComparisons, searchQuery, tierFilter, groupFilter, taxonomicFilter, varianceFilter, speciesOverrides]);

  // Stats summaries
  const comparisonStats = useMemo(() => {
    let increased = 0;
    let stable = 0;
    let decreased = 0;
    let needsTaxonomy = 0;
    let discrepancies = 0;

    speciesComparisons.forEach(c => {
      if (c.variance_tier === 'INCREASED') increased++;
      else if (c.variance_tier === 'DECREASED') decreased++;
      else stable++;

      if (c.species.taxonomic_status === 'Needs taxonomic review') needsTaxonomy++;
      const disc = evaluateSpeciesDiscrepancy(c.species);
      if (disc.hasDiscrepancy) discrepancies++;
    });

    return {
      total: speciesComparisons.length,
      increased,
      stable,
      decreased,
      needsTaxonomy,
      discrepancies
    };
  }, [speciesComparisons]);

  // Zone statistics (count reports per zone)
  const zoneStats = useMemo(() => {
    const stats: Record<string, { patrols: number; occurrences: number; strikes: number }> = {};
    WHMP_ZONES.forEach(z => {
      stats[z.id] = { patrols: 0, occurrences: 0, strikes: 0 };
    });

    patrols.forEach(p => {
      if (p.whmpZoneId && stats[p.whmpZoneId]) stats[p.whmpZoneId].patrols++;
    });
    occurrences.forEach(o => {
      if (o.whmpZoneId && stats[o.whmpZoneId]) stats[o.whmpZoneId].occurrences++;
    });
    strikes.forEach(s => {
      if (s.whmpZoneId && stats[s.whmpZoneId]) stats[s.whmpZoneId].strikes++;
    });

    return stats;
  }, [patrols, occurrences, strikes]);

  // Handlers
  const handleApproveThresholds = async () => {
    try {
      const res = await authFetch('/api/whmp/thresholds/approve', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remarks: thresholdApprovalRemarks,
          dasarRujukan: likelihoodConfig.dasarRujukan || []
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(translateError(data.errorCode, data.error || t('whmp.toastApproveError')));
      setLikelihoodConfig(data.config);
      setIsApproveThresholdModalOpen(false);
      showToast(t('whmp.toastApproveSuccess'));
    } catch (err: any) {
      showToast(t('whmp.errPrefix', { message: err.message }));
    }
  };

  const handleSaveRuleReferences = async (nextRefs: SelectedRegulationRef[]) => {
    setLikelihoodConfig((prev) => ({ ...prev, dasarRujukan: nextRefs }));
    if (!canEditRiskRules) return;
    setIsSavingRuleRefs(true);
    try {
      const res = await authFetch('/api/whmp/config/references', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dasarRujukan: nextRefs })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(translateError(data.errorCode, data.error || 'Gagal menyimpan dasar rujukan'));
      if (data.config) setLikelihoodConfig(data.config);
      showToast('Dasar rujukan aturan risiko WHMP berhasil diperbarui.');
    } catch (err: any) {
      showToast(t('whmp.errPrefix', { message: err.message }));
    } finally {
      setIsSavingRuleRefs(false);
    }
  };

  const handleOpenTaxonomyModal = (sp: WHMPSpecies) => {
    if (!canEditRiskRules) {
      showToast(t('whmp.toastTaxonomyDenied'));
      return;
    }
    setSelectedSpeciesForTaxonomy(sp);
    setTaxonomyCorrectedName(sp.latin_name_corrected);
    setTaxonomyNotes(sp.taxonomic_notes || '');
    setTaxonomyStatusChoice(sp.taxonomic_status);
    setIsTaxonomyModalOpen(true);
  };

  const handleSaveTaxonomy = async () => {
    if (!selectedSpeciesForTaxonomy) return;
    try {
      const res = await authFetch(`/api/whmp/species/${selectedSpeciesForTaxonomy.id}/taxonomy`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: taxonomyStatusChoice,
          correctedName: taxonomyCorrectedName,
          notes: taxonomyNotes
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(translateError(data.errorCode, data.error || t('whmp.toastTaxonomyError')));

      setSpeciesCatalog(prev => prev.map(s => s.id === selectedSpeciesForTaxonomy.id ? data.species : s));
      setIsTaxonomyModalOpen(false);
      showToast(t('whmp.toastTaxonomySuccess', {
        name: formatSpeciesDisplay(toBab2SpeciesInput(selectedSpeciesForTaxonomy), lang, speciesOverrides)
      }));
    } catch (err: any) {
      showToast(t('whmp.errPrefix', { message: err.message }));
    }
  };

  const handleCreateProposedSpecies = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/whmp/proposed-species', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          common_name_id: newCommonId,
          common_name_en: newCommonEn,
          proposed_latin_name: newLatin,
          group: newGroup,
          proposed_severity: newSeverity,
          severity_justification: newJustification,
          estimated_likelihood: newLikelihood,
          first_observed_zone_id: newZoneId,
          first_observed_location_desc: newLocationDesc,
          estimated_population: newPopulation
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(translateError(data.errorCode, data.error || t('whmp.toastProposeError')));
      setProposedSpeciesList(prev => [data.proposedSpecies, ...prev]);
      setIsProposedModalOpen(false);
      showToast(t('whmp.toastProposeSuccess', { name: newCommonId }));
      setNewCommonId('');
      setNewCommonEn('');
      setNewLatin('');
      setNewJustification('');
      setNewLocationDesc('');
    } catch (err: any) {
      showToast(t('whmp.errPrefix', { message: err.message }));
    }
  };

  const handleReviewProposedSpecies = async (id: string, action: 'APPROVE' | 'REJECT' | 'UNDER_REVIEW') => {
    try {
      const res = await authFetch(`/api/whmp/proposed-species/${id}/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          review_notes: action === 'APPROVE' ? 'Approved into WHMP catalog.' : 'Rejected / Needs further confirmation.'
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(translateError(data.errorCode, data.error || t('whmp.toastReviewError')));

      setProposedSpeciesList(prev => prev.map(p => p.id === id ? data.proposed : p));
      if (data.addedToCatalog) {
        setSpeciesCatalog(prev => [...prev, data.addedToCatalog]);
        showToast(t('whmp.toastReviewApproved'));
      } else {
        showToast(data.message);
      }
    } catch (err: any) {
      showToast(t('whmp.errPrefix', { message: err.message }));
    }
  };

  const getTierBadgeStyle = (tier: RiskTier) => {
    switch (tier) {
      case 'High':
        return 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800';
      case 'Moderate to High':
        return 'bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-800';
      case 'Moderate':
        return 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800';
      case 'Low to Moderate':
        return 'bg-lime-100 dark:bg-lime-950/60 text-lime-700 dark:text-lime-300 border-lime-300 dark:border-lime-800';
      case 'Low':
        return 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-300';
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-18 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-sky-500/30 flex items-center space-x-3 text-xs animate-in fade-in slide-in-from-top-3">
          <div className="p-1 rounded bg-sky-500 text-slate-900">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold">{t('whmp.toastTitle')}</p>
            <p className="text-slate-300 text-[11px]">{toastMessage}</p>
          </div>
        </div>
      )}

      {/* Main Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-xl border border-sky-800/40 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-gradient-to-l from-sky-500/10 to-transparent pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-400/30 tracking-wider uppercase">
                {t('whmp.badgeChapter')}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-400/30">
                {t('whmp.badgeAirport')}
              </span>
              {likelihoodConfig.isPlaceholder ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/30 text-amber-200 border border-amber-400/40 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-300" />
                  <span>{t('whmp.thresholdPlaceholder')}</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                  <span>{t('whmp.thresholdApproved')}</span>
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-sky-400" />
              <span>{t('whmp.title')}</span>
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {t('whmp.subtitle')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsProposedModalOpen(true)}
              className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('whmp.proposeBtn')}</span>
            </button>
            <button
              type="button"
              onClick={fetchWhmpData}
              disabled={loading}
              className="p-2 bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl transition cursor-pointer"
              title={t('whmp.refreshTitle')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          </div>
        </div>

        {/* Placeholder Warning Banner */}
        {likelihoodConfig.isPlaceholder && (
          <div className="mt-4 p-3 bg-amber-500/15 border border-amber-500/40 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-start gap-2.5">
              <AlertOctagon className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">
                  {t('whmp.overlapTitle')}
                </p>
                <p className="text-[11px] text-amber-300/90 mt-0.5">
                  {t('whmp.overlapDesc')}
                </p>
              </div>
            </div>
            {canEditRiskRules && (
              <button
                type="button"
                onClick={() => setIsApproveThresholdModalOpen(true)}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition shrink-0 cursor-pointer shadow-xs"
              >
                {t('whmp.approveThresholdBtn')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Sub-Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto text-xs">
        <button
          type="button"
          onClick={() => setActiveSubTab('comparison')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeSubTab === 'comparison'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>{t('whmp.tabComparison', { count: formatLocaleNumber(speciesCatalog.length, lang) })}</span>
          {comparisonStats.increased > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px]">
              {t('whmp.escalationBadge', { count: formatLocaleNumber(comparisonStats.increased, lang) })}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('matrix')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeSubTab === 'matrix'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{t('whmp.tabMatrix')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('zones')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeSubTab === 'zones'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>{t('whmp.tabZones')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('proposed')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeSubTab === 'proposed'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>{t('whmp.tabProposed')}</span>
          {proposedSpeciesList.filter(p => p.status === 'PROPOSED').length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
              {t('whmp.queueBadge', { count: formatLocaleNumber(proposedSpeciesList.filter(p => p.status === 'PROPOSED').length, lang) })}
            </span>
          )}
        </button>
      </div>

      {/* SUB-TAB 1: WHMP VS ACTUAL DASHBOARD */}
      {activeSubTab === 'comparison' && (
        <div className="space-y-4">
          {/* Top Quick Stats Pill Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500 text-[11px] block">{t('whmp.statCatalog')}</span>
              <span className="text-lg font-bold text-slate-900 dark:text-white">{formatLocaleNumber(comparisonStats.total, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statCatalogSub')}</span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-rose-200 dark:border-rose-900/40 text-xs">
              <span className="text-rose-600 dark:text-rose-400 text-[11px] block font-semibold flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> {t('whmp.statEscalation')}
              </span>
              <span className="text-lg font-bold text-rose-600 dark:text-rose-400">{formatLocaleNumber(comparisonStats.increased, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statEscalationSub')}</span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500 text-[11px] block flex items-center gap-1">
                <Minus className="w-3 h-3" /> {t('whmp.statStable')}
              </span>
              <span className="text-lg font-bold text-slate-700 dark:text-slate-300">{formatLocaleNumber(comparisonStats.stable, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statStableSub')}</span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/40 text-xs">
              <span className="text-emerald-600 dark:text-emerald-400 text-[11px] block font-semibold flex items-center gap-1">
                <TrendingDown className="w-3 h-3" /> {t('whmp.statControlled')}
              </span>
              <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatLocaleNumber(comparisonStats.decreased, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statControlledSub')}</span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-amber-200 dark:border-amber-900/40 text-xs">
              <span className="text-amber-600 dark:text-amber-400 text-[11px] block font-semibold">
                {t('whmp.statTaxonomy')}
              </span>
              <span className="text-lg font-bold text-amber-600 dark:text-amber-400">{formatLocaleNumber(comparisonStats.needsTaxonomy, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statTaxonomySub')}</span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-purple-200 dark:border-purple-900/40 text-xs">
              <span className="text-purple-600 dark:text-purple-400 text-[11px] block font-semibold">
                {t('whmp.statAnomaly')}
              </span>
              <span className="text-lg font-bold text-purple-600 dark:text-purple-400">{formatLocaleNumber(comparisonStats.discrepancies, lang)}</span>
              <span className="text-[10px] text-slate-400 block">{t('whmp.statAnomalySub')}</span>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('whmp.searchPlaceholder')}
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <select
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none text-xs"
                >
                  <option value="all">{t('whmp.allTiers')}</option>
                  <option value="High">{t('whmp.tierHighOption')}</option>
                  <option value="Moderate to High">{t('whmp.tierModHighOption')}</option>
                  <option value="Moderate">{t('whmp.tierModOption')}</option>
                  <option value="Low to Moderate">{t('whmp.tierLowModOption')}</option>
                  <option value="Low">{t('whmp.tierLowOption')}</option>
                </select>

                <select
                  value={varianceFilter}
                  onChange={(e) => setVarianceFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none text-xs"
                >
                  <option value="all">{t('whmp.allTrends')}</option>
                  <option value="INCREASED">{t('whmp.trendIncreased')}</option>
                  <option value="STABLE">{t('whmp.trendStable')}</option>
                  <option value="DECREASED">{t('whmp.trendDecreased')}</option>
                </select>

                <select
                  value={taxonomicFilter}
                  onChange={(e) => setTaxonomicFilter(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 outline-none text-xs"
                >
                  <option value="all">{t('whmp.allTaxonomy')}</option>
                  <option value="Needs taxonomic review">{t('whmp.taxNeedsReview')}</option>
                  <option value="Verified">{t('whmp.taxVerified')}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Comparison Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto max-h-[650px] overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 sticky top-0 z-10 select-none">
                  <tr>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold w-12 text-center">{t('whmp.colNo')}</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold min-w-[200px]">{t('whmp.colSpecies')}</th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-center min-w-[150px]">
                      {t('whmp.colBaseline')}
                      <span className="block text-[10px] font-normal text-slate-500">{t('whmp.colBaselineSub')}</span>
                    </th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-center min-w-[170px]">
                      {t('whmp.colActual')}
                      <span className="block text-[10px] font-normal text-slate-500">{t('whmp.colActualSub')}</span>
                    </th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-center min-w-[150px]">
                      {t('whmp.colComputed')}
                      <span className="block text-[10px] font-normal text-slate-500">{t('whmp.colComputedSub')}</span>
                    </th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-center min-w-[130px]">
                      {t('whmp.colVariance')}
                      <span className="block text-[10px] font-normal text-slate-500">{t('whmp.colVarianceSub')}</span>
                    </th>
                    <th className="p-3 border-b border-slate-200 dark:border-slate-700 font-semibold text-center w-28">{t('whmp.colAction')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredComparisons.map((item, idx) => {
                    const sp = item.species;
                    const disc = evaluateSpeciesDiscrepancy(sp);
                    const displaySpeciesName = formatSpeciesDisplay(toBab2SpeciesInput(sp), lang, speciesOverrides);

                    return (
                      <tr 
                        key={sp.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="p-3 text-center text-slate-400 font-mono">
                          {sp.species_number || idx + 1}
                        </td>
                        <td className="p-3 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {displaySpeciesName}
                            </span>
                          </div>

                          <div className="text-[11px] font-mono space-y-0.5">
                            <div className="text-slate-500">
                              <span className="text-[10px] text-slate-400 uppercase">{t('whmp.whmpWrittenLabel')}</span>{' '}
                              <span className="italic">{sp.latin_name_as_written}</span>
                            </div>
                            {sp.latin_name_as_written !== sp.latin_name_corrected && (
                              <div className="text-sky-700 dark:text-sky-400">
                                <span className="text-[10px] text-sky-500 uppercase">{t('whmp.taxonomyCorrectedLabel')}</span>{' '}
                                <span className="italic font-semibold">{sp.latin_name_corrected}</span>
                              </div>
                            )}
                          </div>

                          {/* Badges */}
                          <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                              {getGroupDisplay(sp.group)}
                            </span>
                            {sp.taxonomic_status === 'Needs taxonomic review' ? (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 flex items-center gap-1">
                                <HelpCircle className="w-2.5 h-2.5" />
                                <span>{t('whmp.statusNeedsReview')}</span>
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 flex items-center gap-1">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                <span>{t('whmp.statusVerified')}</span>
                              </span>
                            )}
                            {disc.hasDiscrepancy && (
                              <span 
                                className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-100 text-purple-800 border border-purple-300 flex items-center gap-1 cursor-help"
                                title={t('whmp.discrepancyTitle', { detail: disc.detail })}
                              >
                                <AlertTriangle className="w-2.5 h-2.5 text-purple-600" />
                                <span>{t('whmp.discrepancyBadge')}</span>
                              </span>
                            )}
                          </div>
                        </td>

                        {/* WHMP Baseline Assessment */}
                        <td className="p-3 text-center">
                          <div className="inline-flex flex-col items-center space-y-1">
                            <div className="flex items-center gap-1">
                              <span className="px-1.5 py-0.5 rounded font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs border border-slate-300 dark:border-slate-700" title={`Likelihood ${sp.likelihood_level.letter} (${sp.likelihood_level.number})`}>
                                L: {sp.likelihood_level.letter} ({sp.likelihood_level.number})
                              </span>
                              <span className="text-slate-400">&bull;</span>
                              <span className="px-1.5 py-0.5 rounded font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs border border-slate-300 dark:border-slate-700" title={`Severity ${t('whmp.levelPrefix', { level: sp.severity_level })}`}>
                                S: {sp.severity_level}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTierBadgeStyle(sp.risk_tier)}`}>
                                {t('whmp.scoreLabel', { score: sp.risk_score })} &bull; {sp.risk_tier}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Actual Operational Reports */}
                        <td className="p-3 text-center">
                          <div className="inline-flex flex-col items-center space-y-1 text-[11px]">
                            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                              <span>{t('whmp.daysObserved', { count: formatLocaleNumber(item.actual_days_observed_year, lang) })}</span>
                              <span className="text-slate-300">&bull;</span>
                              <span>{t('whmp.individualsCount', { count: formatLocaleNumber(item.actual_total_sightings_count, lang) })}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {t('whmp.strikeLine')} <strong className={item.actual_strikes_count > 0 ? 'text-rose-600 font-bold' : 'text-slate-400'}>{t('whmp.incidentsCount', { count: formatLocaleNumber(item.actual_strikes_count, lang) })}</strong>
                            </div>
                          </div>
                        </td>

                        {/* Actual Computed Likelihood & Risk */}
                        <td className="p-3 text-center">
                          <div className="inline-flex flex-col items-center space-y-1">
                            <div className="flex items-center gap-1">
                              <span className="px-1.5 py-0.5 rounded font-mono font-bold bg-sky-50 dark:bg-sky-950 text-sky-800 dark:text-sky-200 text-xs border border-sky-300 dark:border-sky-800" title={t('whmp.approachTooltip', { a1: item.computed_likelihood_approach1, a2: item.computed_likelihood_approach2 })}>
                                L: {item.computed_likelihood_adopted}
                              </span>
                              <span className="text-slate-400">&bull;</span>
                              <span className="px-1.5 py-0.5 rounded font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs border border-slate-300 dark:border-slate-700">
                                S: {sp.severity_level}
                              </span>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getTierBadgeStyle(item.computed_tier)}`}>
                              {t('whmp.scoreLabel', { score: item.computed_score })} &bull; {item.computed_tier}
                            </span>
                          </div>
                        </td>

                        {/* Variance & Revision Guidance */}
                        <td className="p-3 text-center">
                          {item.variance_tier === 'INCREASED' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 flex items-center gap-1">
                                <TrendingUp className="w-3 h-3 text-rose-600" />
                                <span>{t('whmp.escalationPill', { score: item.variance_score })}</span>
                              </span>
                              <span className="text-[9px] text-rose-600 dark:text-rose-400">{t('whmp.escalationSub')}</span>
                            </div>
                          )}
                          {item.variance_tier === 'DECREASED' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1">
                                <TrendingDown className="w-3 h-3 text-emerald-600" />
                                <span>{t('whmp.controlledPill', { score: item.variance_score })}</span>
                              </span>
                              <span className="text-[9px] text-emerald-600 dark:text-emerald-400">{t('whmp.controlledSub')}</span>
                            </div>
                          )}
                          {item.variance_tier === 'STABLE' && (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300 flex items-center gap-1">
                                <Minus className="w-3 h-3 text-slate-400" />
                                <span>{t('whmp.stablePill')}</span>
                              </span>
                              <span className="text-[9px] text-slate-400">{t('whmp.stableSub')}</span>
                            </div>
                          )}
                        </td>

                        {/* Action Column */}
                        <td className="p-3 text-center">
                          {canEditRiskRules ? (
                            <button
                              type="button"
                              onClick={() => handleOpenTaxonomyModal(sp)}
                              className="px-2 py-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded border border-sky-200 dark:border-sky-800 transition cursor-pointer"
                              title={t('whmp.reviewBtnTitle')}
                            >
                              {t('whmp.reviewBtn')}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">{t('whmp.readOnly')}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: RISK MATRIX 5X5 & LOOKUP TABLE */}
      {activeSubTab === 'matrix' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-600" />
                  <span>{t('whmp.matrixTitle')}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {t('whmp.matrixSubtitle')}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono">
                <span>{t('whmp.matrixCols')}</span>
                <span>&bull;</span>
                <span>{t('whmp.matrixRows')}</span>
              </div>
            </div>

            {/* Dasar Rujukan Regulasi Aturan Risiko WHMP */}
            <RegulationRefSelector
              regulations={regulations}
              selectedRefs={likelihoodConfig.dasarRujukan || []}
              onChange={handleSaveRuleReferences}
              defaultModuleTag="WHR"
              staleVerificationMonths={staleVerificationMonths}
              readOnly={!canEditRiskRules || isSavingRuleRefs}
              title="Dasar Rujukan Regulasi Matriks & Ambang WHMP"
              helperText="Rujukan regulasi dari Pustaka Regulasi yang mendasari ambang batas Likelihood, Severity, dan zonasi risiko."
              onOpenRegulationDetail={onOpenRegulationDetail}
            />

            {/* Matrix Grid 5x5 */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center">
                <thead>
                  <tr>
                    <th className="p-2 border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 w-28">
                      {t('whmp.matrixCorner')}
                    </th>
                    {[1, 2, 3, 4, 5].map((sev) => (
                      <th 
                        key={sev}
                        className="p-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-800 dark:text-slate-200"
                      >
                        <div>{t('whmp.levelPrefix', { level: sev })}</div>
                        <div className="text-[10px] font-normal text-slate-500 truncate">{t(`whmp.severityLabel${sev}`).split('(')[0]}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(['E', 'D', 'C', 'B', 'A'] as LikelihoodLetter[]).map((likLetter) => {
                    const likInfo = WHMP_LIKELIHOOD_SCALE[likLetter];
                    return (
                      <tr key={likLetter}>
                        {/* Likelihood Row Header */}
                        <td className="p-2.5 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-left">
                          <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded bg-sky-600 text-white flex items-center justify-center font-mono text-[11px]">
                              {likLetter}
                            </span>
                            <span>{t('whmp.levelPrefix', { level: likInfo.number })}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{t(`whmp.likelihoodLabel${likLetter}`).split('(')[0]}</div>
                        </td>

                        {/* 5 Severity Columns */}
                        {([1, 2, 3, 4, 5] as SeverityLevel[]).map((sevLevel) => {
                          const cell = WHMP_RISK_MATRIX[likLetter][sevLevel];
                          const isSelected = selectedCell?.likelihood === likLetter && selectedCell?.severity === sevLevel;

                          return (
                            <td
                              key={sevLevel}
                              onClick={() => setSelectedCell({ likelihood: likLetter, severity: sevLevel })}
                              className={`p-3 border border-slate-200 dark:border-slate-700 cursor-pointer transition-all relative ${
                                cell.colorCode.bg
                              } ${
                                isSelected ? 'ring-3 ring-sky-500 z-10 scale-[1.02] shadow-md' : 'hover:opacity-90'
                              }`}
                            >
                              <div className="flex flex-col items-center justify-center space-y-1">
                                <span className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                                  {cell.score}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cell.colorCode.badgeBg}`}>
                                  {cell.tier}
                                </span>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Legend Tiers */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="font-semibold text-slate-500">{t('whmp.tiersLegendLabel')}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px]">Low (1-2)</span>
              <span className="px-2 py-0.5 rounded bg-lime-600 text-white font-bold text-[10px]">Low to Moderate (3-6)</span>
              <span className="px-2 py-0.5 rounded bg-amber-500 text-white font-bold text-[10px]">Moderate (7-12)</span>
              <span className="px-2 py-0.5 rounded bg-orange-500 text-white font-bold text-[10px]">Moderate to High (13-18)</span>
              <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold text-[10px]">High (19-25)</span>
            </div>
          </div>

          {/* Interactive Cell Inspector Detail */}
          {selectedCell && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 border border-sky-300 dark:border-sky-800/60 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-sky-600 text-white font-bold font-mono text-sm flex items-center justify-center">
                    {selectedCell.likelihood}{selectedCell.severity}
                  </span>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {t('whmp.cellDetailTitle', { lik: selectedCell.likelihood, sev: selectedCell.severity })}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      {t('whmp.cellDetailMeta', {
                        score: WHMP_RISK_MATRIX[selectedCell.likelihood][selectedCell.severity].score,
                        tier: WHMP_RISK_MATRIX[selectedCell.likelihood][selectedCell.severity].tier
                      })}
                    </p>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${WHMP_RISK_MATRIX[selectedCell.likelihood][selectedCell.severity].colorCode.badgeBg}`}>
                  {WHMP_RISK_MATRIX[selectedCell.likelihood][selectedCell.severity].tier}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="font-bold text-slate-600 dark:text-slate-300 block uppercase tracking-wider text-[10px]">
                    {t('whmp.cellFreqHeading', { lik: selectedCell.likelihood })}
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 font-semibold">{t(`whmp.likelihoodLabel${selectedCell.likelihood}`)}</p>
                  {lang === 'id' && (
                    <p className="text-[11px] text-slate-500">{WHMP_LIKELIHOOD_SCALE[selectedCell.likelihood].labelEn}</p>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="font-bold text-slate-600 dark:text-slate-300 block uppercase tracking-wider text-[10px]">
                    {t('whmp.cellImpactHeading', { sev: selectedCell.severity })}
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 font-semibold">{t(`whmp.severityLabel${selectedCell.severity}`)}</p>
                  <p className="text-[11px] text-slate-500">{t(`whmp.severityAircraft${selectedCell.severity}`)}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1">
                  <span className="font-bold text-slate-600 dark:text-slate-300 block uppercase tracking-wider text-[10px]">
                    {t('whmp.cellActionHeading')}
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 font-semibold leading-relaxed">
                    {t(`whmp.matrixAction${selectedCell.likelihood}${selectedCell.severity}`)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: ZONASI WILAYAH 1-6 */}
      {activeSubTab === 'zones' && (
        <div className="space-y-4">
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{t('whmp.zonesInfoTitle')}</p>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                {t('whmp.zonesInfoBody')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {WHMP_ZONES.map((zone) => {
              const countInfo = zoneStats[zone.id] || { patrols: 0, occurrences: 0, strikes: 0 };

              return (
                <div
                  key={zone.id}
                  className={`bg-white dark:bg-slate-900 rounded-2xl p-4.5 border transition-all ${
                    zone.isCritical 
                      ? 'border-rose-300 dark:border-rose-900/60 shadow-xs' 
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className={`w-8 h-8 rounded-xl font-bold flex items-center justify-center font-mono text-sm ${
                        zone.isCritical ? 'bg-rose-600 text-white' : 'bg-slate-700 text-white'
                      }`}>
                        Z{zone.zoneNumber}
                      </span>
                      <div>
                        <h4 className="font-bold text-xs text-slate-900 dark:text-white leading-tight">
                          {formatZoneDisplayName(zone.name, lang)}
                        </h4>
                        <span className="text-[10px] text-slate-400 font-mono">{zone.code}</span>
                      </div>
                    </div>

                    {zone.isCritical ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 flex items-center gap-1 shrink-0 animate-pulse">
                        <AlertTriangle className="w-2.5 h-2.5 text-rose-600" />
                        <span>{t('whmp.badgeCritical')}</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 shrink-0">
                        {t('whmp.badgeNonCritical')}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-3 min-h-[48px]">
                    {t(`whmp.zone${zone.zoneNumber}Desc`)}
                  </p>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-400 text-[11px]">{t('whmp.zoneActivityLabel')}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-sky-600" title="WOR">{countInfo.patrols}P</span>
                      <span className="text-amber-600" title="WHR">{countInfo.occurrences}O</span>
                      <span className="text-rose-600 font-bold" title="WSR">{countInfo.strikes}S</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: ALUR USULAN SPESIES BARU */}
      {activeSubTab === 'proposed' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('whmp.proposedHeaderTitle')}
              </h3>
              <p className="text-xs text-slate-500">
                {t('whmp.proposedHeaderDesc')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsProposedModalOpen(true)}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('whmp.proposedAddBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {proposedSpeciesList.map((item) => {
              const proposedDisplayName = formatSpeciesDisplay(
                {
                  id: item.id,
                  common_name_id: item.common_name_id,
                  latin_name: item.proposed_latin_name,
                  nama_inggris: item.common_name_en,
                },
                lang,
                speciesOverrides
              );
              const statusLabel =
                item.status === 'APPROVED'
                  ? t('whmp.approveBtn')
                  : item.status === 'REJECTED'
                  ? (lang === 'en' ? 'Rejected' : 'Ditolak')
                  : item.status === 'UNDER_REVIEW'
                  ? (lang === 'en' ? 'Under Review' : 'Dalam Tinjauan')
                  : (lang === 'en' ? 'Proposed' : 'Diusulkan');

              return (
              <div 
                key={item.id}
                className="bg-white dark:bg-slate-900 rounded-2xl p-4.5 border border-slate-200 dark:border-slate-800 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                        {proposedDisplayName}
                      </h4>
                      {lang === 'id' && item.common_name_en && (
                        <span className="text-xs text-slate-400">({item.common_name_en})</span>
                      )}
                    </div>
                    <p className="text-xs font-mono italic text-sky-600 dark:text-sky-400">
                      {item.proposed_latin_name}
                    </p>
                  </div>

                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    item.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-300' :
                    item.status === 'REJECTED' ? 'bg-rose-50 text-rose-700 border-rose-300' :
                    item.status === 'UNDER_REVIEW' ? 'bg-purple-50 text-purple-700 border-purple-300' :
                    'bg-amber-50 text-amber-700 border-amber-300'
                  }`}>
                    {statusLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">{t('whmp.groupLabel')}</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{getGroupDisplay(item.group)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">{t('whmp.proposedSeverityLabel')}</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{t('whmp.levelPrefix', { level: item.proposed_severity })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">{t('whmp.estimatedLikelihoodLabel')}</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{t('whmp.levelPrefix', { level: item.estimated_likelihood })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase">{t('whmp.firstObservedLabel')}</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{item.first_observed_date}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>{t('whmp.justificationLabel')}</strong> {item.severity_justification}
                </p>

                {item.first_observed_location_desc && (
                  <p className="text-[11px] text-slate-500">
                    <strong>{t('whmp.locationLabel')}</strong> {item.first_observed_location_desc}
                  </p>
                )}

                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{t('whmp.proposedByLabel', { name: item.proposed_by_name })}</span>
                  
                  {/* Supervisor Action buttons */}
                  {item.status === 'PROPOSED' && canEditRiskRules && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReviewProposedSpecies(item.id, 'APPROVE')}
                        className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-bold transition cursor-pointer flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>{t('whmp.approveBtn')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewProposedSpecies(item.id, 'REJECT')}
                        className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded text-[10px] font-bold transition cursor-pointer flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        <span>{t('whmp.rejectBtn')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL 1: AJUKAN SPESIES BARU */}
      {isProposedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            <div className="bg-slate-900 text-white p-4.5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-sky-500/20 text-sky-400 rounded-xl border border-sky-500/30">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">{t('whmp.modalProposeTitle')}</h3>
                  <p className="text-[11px] text-slate-400">{t('whmp.modalProposeSub')}</p>
                </div>
              </div>
              <button
                onClick={() => setIsProposedModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProposedSpecies} className="p-5 overflow-y-auto space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldCommonId')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newCommonId}
                    onChange={(e) => setNewCommonId(e.target.value)}
                    placeholder={t('whmp.fieldCommonIdPlaceholder')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldCommonEn')}
                  </label>
                  <input
                    type="text"
                    value={newCommonEn}
                    onChange={(e) => setNewCommonEn(e.target.value)}
                    placeholder={t('whmp.fieldCommonEnPlaceholder')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldLatin')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newLatin}
                    onChange={(e) => setNewLatin(e.target.value)}
                    placeholder={t('whmp.fieldLatinPlaceholder')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono italic outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldGroup')}
                  </label>
                  <select
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value="Burung (Aves)">{t('whmp.groupBirds')}</option>
                    <option value="Mamalia">{t('whmp.groupMammals')}</option>
                    <option value="Reptil">{t('whmp.groupReptiles')}</option>
                    <option value="Amfibi">{t('whmp.groupAmphibians')}</option>
                    <option value="Lainnya">{t('whmp.groupOther')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldSeverity')}
                  </label>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(Number(e.target.value) as any)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value={1}>{t('whmp.sevOpt1')}</option>
                    <option value={2}>{t('whmp.sevOpt2')}</option>
                    <option value={3}>{t('whmp.sevOpt3')}</option>
                    <option value={4}>{t('whmp.sevOpt4')}</option>
                    <option value={5}>{t('whmp.sevOpt5')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldLikelihood')}
                  </label>
                  <select
                    value={newLikelihood}
                    onChange={(e) => setNewLikelihood(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    <option value="A">{t('whmp.likOptA')}</option>
                    <option value="B">{t('whmp.likOptB')}</option>
                    <option value="C">{t('whmp.likOptC')}</option>
                    <option value="D">{t('whmp.likOptD')}</option>
                    <option value="E">{t('whmp.likOptE')}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('whmp.fieldJustification')}
                </label>
                <textarea
                  rows={2}
                  required
                  value={newJustification}
                  onChange={(e) => setNewJustification(e.target.value)}
                  placeholder={t('whmp.fieldJustificationPlaceholder')}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldZone')}
                  </label>
                  <select
                    value={newZoneId}
                    onChange={(e) => setNewZoneId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  >
                    {WHMP_ZONES.map(z => (
                      <option key={z.id} value={z.id}>
                        {formatZoneDisplayName(z.name, lang)} {z.isCritical ? `⚠️ (${t('whmp.badgeCritical')})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('whmp.fieldLocation')}
                  </label>
                  <input
                    type="text"
                    value={newLocationDesc}
                    onChange={(e) => setNewLocationDesc(e.target.value)}
                    placeholder={t('whmp.fieldLocationPlaceholder')}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsProposedModalOpen(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-semibold rounded-xl transition shadow-xs cursor-pointer"
                >
                  {t('whmp.submitProposalBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: REVIEW TAKSONOMI SPESIES */}
      {isTaxonomyModalOpen && selectedSpeciesForTaxonomy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md overflow-hidden">
            <div className="bg-slate-900 text-white p-4.5 flex items-center justify-between border-b border-slate-800">
              <div>
                <h3 className="font-bold text-sm text-white">{t('whmp.modalTaxTitle')}</h3>
                <p className="text-[11px] text-slate-400">
                  {formatSpeciesDisplay(toBab2SpeciesInput(selectedSpeciesForTaxonomy), lang, speciesOverrides)}
                </p>
              </div>
              <button
                onClick={() => setIsTaxonomyModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1 font-mono">
                <span className="text-[10px] text-slate-400 uppercase block">{t('whmp.taxWrittenWhmp')}</span>
                <span className="font-bold italic text-slate-800 dark:text-slate-200">
                  {selectedSpeciesForTaxonomy.latin_name_as_written}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('whmp.taxCorrectedInput')}
                </label>
                <input
                  type="text"
                  value={taxonomyCorrectedName}
                  onChange={(e) => setTaxonomyCorrectedName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono italic outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('whmp.taxStatusInput')}
                </label>
                <select
                  value={taxonomyStatusChoice}
                  onChange={(e) => setTaxonomyStatusChoice(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                >
                  <option value="Verified">{t('whmp.taxStatusOptVerified')}</option>
                  <option value="Needs taxonomic review">{t('whmp.taxStatusOptNeedsReview')}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('whmp.taxNotesInput')}
                </label>
                <textarea
                  rows={2}
                  value={taxonomyNotes}
                  onChange={(e) => setTaxonomyNotes(e.target.value)}
                  placeholder={t('whmp.taxNotesPlaceholder')}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsTaxonomyModalOpen(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveTaxonomy}
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-semibold rounded-xl transition shadow-xs cursor-pointer"
                >
                  {t('whmp.saveStatusBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: PENGESAHAN AMBANG BATAS THRESHOLD */}
      {isApproveThresholdModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md overflow-hidden">
            <div className="bg-slate-900 text-white p-4.5 flex items-center justify-between border-b border-slate-800">
              <div>
                <h3 className="font-bold text-sm text-white">{t('whmp.modalApproveTitle')}</h3>
                <p className="text-[11px] text-slate-400">{t('whmp.modalApproveSub')}</p>
              </div>
              <button
                onClick={() => setIsApproveThresholdModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl text-amber-900 dark:text-amber-200">
                <p className="font-bold">{t('whmp.approveConfirmHeading')}</p>
                <p className="text-[11px] mt-0.5 leading-relaxed">
                  {t('whmp.approveConfirmBody')}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('whmp.approveRemarksLabel')}
                </label>
                <textarea
                  rows={3}
                  value={thresholdApprovalRemarks}
                  onChange={(e) => setThresholdApprovalRemarks(e.target.value)}
                  placeholder={t('whmp.approveRemarksPlaceholder')}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <RegulationRefSelector
                regulations={regulations}
                selectedRefs={likelihoodConfig.dasarRujukan || []}
                onChange={(nextRefs) => setLikelihoodConfig((prev) => ({ ...prev, dasarRujukan: nextRefs }))}
                defaultModuleTag="WHR"
                staleVerificationMonths={staleVerificationMonths}
                title="Dasar Rujukan Regulasi Pengesahan Ambang"
                helperText="Pilih dokumen regulasi dari Pustaka Regulasi sebagai dasar pengesahan ambang."
                onOpenRegulationDetail={onOpenRegulationDetail}
              />

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsApproveThresholdModalOpen(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleApproveThresholds}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl transition shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('whmp.approveConfirmBtn')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
