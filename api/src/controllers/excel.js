const express = require('express');
const passport = require('passport');
const router = express.Router();
const { capture } = require('../services/sentry');
const { graphFetchWithSession, getSiteId, exportExcelFile, sharePointSiteName } = require('../services/microsoftGraph');
const { GAINS_WORKSHEET, EMISSIONS_WORKSHEET, ACTION_GAINS_RANGES, ACTION_EMISSIONS_RANGES, EMISSION_TYPES, INSTANCE_END_COL, INDICATORS_CONFIG, extractAggregation } = require('../services/aggregationReader');
const EconomicActor = require('../models/economic_actor');
const Collectivity = require('../models/collectivity');
const Action = require('../models/action');
const ERROR_CODES = require('../utils/errorCodes');
const { areResultsHidden, areActionResultsHidden, areHomeResultsHidden } = require('../utils/results');
const { isApprovedMember, isActionInCollectivity } = require('../utils/collectivityAccess');
const { hasInvalidIds } = require('../utils/search');

router.post('/action_aggregation', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const { collectivity, date_start, date_end } = req.body;
    if (!req.body.action) return res.json({ ok: false, data: { error: 'action is required' } });
    if (!collectivity) return res.json({ ok: false, data: { error: 'collectivity is required' } });
    if (!isApprovedMember(req.user, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    // Fiche relue en base : sa collectivité et son propriétaire ne sont pas pris dans le corps de la requête
    const action = await Action.findById(req.body.action._id);
    if (!action || !isActionInCollectivity(action, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    // Les acteurs économiques ne voient que les résultats de leurs propres actions (vérifié sur la fiche relue en base)
    if (areActionResultsHidden(req.user, action, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    const worksheetKey = action.excel_worksheetname;
    if (!worksheetKey) return res.json({ ok: false, data: { error: 'action has no excel_worksheetname' } });
    if (!ACTION_GAINS_RANGES[worksheetKey]) return res.json({ ok: false, data: { error: `Action '${worksheetKey}' not found in gains configuration` } });

    let aggregationFileId = null;
    if (req.user?.role === 'economic_actor' || (action.type !== 'global' && action.owner === 'economic_actor')) {
      const economicActor = await EconomicActor.findById(req.user?.role === 'economic_actor' ? req.user.economic_actor_id : action.economic_actor_id);
      if (!economicActor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      const actorCollectivity = economicActor.collectivities.find((c) => c.id === (collectivity._id || collectivity.id));
      if (!actorCollectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      aggregationFileId = actorCollectivity.aggregation_excel_file_id;
    }
    if (!aggregationFileId && req.user?.role !== 'economic_actor' && !(action.type !== 'global' && action.owner === 'economic_actor')) {
      aggregationFileId = (await Collectivity.findById(collectivity._id || collectivity.id))?.aggregation_excel_file_id;
    }
    if (!aggregationFileId) return res.json({ ok: false, data: { error: 'No aggregation Excel file configured' } });

    const siteId = await getSiteId();
    const endCol = action.type === 'global' ? 'AS' : INSTANCE_END_COL[action.instance_number];

    const [gainsResult, emResult] = await Promise.all([
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(GAINS_WORKSHEET)}/range(address='A${ACTION_GAINS_RANGES[worksheetKey].dataStartRow}:${endCol}${ACTION_GAINS_RANGES[worksheetKey].dataStartRow + 40}')`),
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(EMISSIONS_WORKSHEET)}/range(address='A${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow}:${endCol}${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow + 40}')`),
    ]);

    const toYearRows = (r) => (r?.values || []).map((row, i) => ({ year: 2010 + i, row })).filter(({ year }) => year <= 2050 && (!date_start || year >= new Date(date_start).getFullYear()) && (!date_end || year <= new Date(date_end).getFullYear()));
    res.json({ ok: true, data: extractAggregation(action, toYearRows(gainsResult), toYearRows(emResult)) });
  } catch (error) {
    capture(error);
    res.status(500).json({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

// Dashboard home : émissions brutes par action/année (onglet "3. Émissions par action").
// Les gains (= écart entre deux situations d'émission) sont dérivés côté front.
router.post('/home_aggregation', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Un compte acteur économique rattaché à une organisation ne voit que ses propres actions (filtre plus bas) ;
    // les autres acteurs économiques (rôle dans la collectivité ciblée) ne voient aucun résultat calculé
    if (areHomeResultsHidden(req.user, req.body.collectivity?._id || req.body.collectivity?.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    const { collectivity } = req.body;
    if (!collectivity) return res.json({ ok: false, data: { error: 'collectivity is required' } });
    if (!isApprovedMember(req.user, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    let aggregationFileId = null;
    if (req.user?.role === 'economic_actor') {
      const economicActor = await EconomicActor.findById(req.user.economic_actor_id);
      if (!economicActor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      const actorCollectivity = economicActor.collectivities.find((c) => c.id === (collectivity._id || collectivity.id));
      if (!actorCollectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      aggregationFileId = actorCollectivity.aggregation_excel_file_id;
    }
    if (!aggregationFileId && req.user?.role !== 'economic_actor') {
      aggregationFileId = (await Collectivity.findById(collectivity._id || collectivity.id))?.aggregation_excel_file_id;
    }
    if (!aggregationFileId) return res.json({ ok: false, data: { error: 'No aggregation Excel file configured' } });

    const siteId = await getSiteId();

    // Même filtrage owner que parent_action_aggregation : un acteur économique ne voit que ses actions,
    // une collectivité ne voit que les siennes (les actions d'acteurs ont aussi un collectivity_id).
    const query = { type: { $in: ['custom', 'reference'] }, collectivity_id: collectivity._id || collectivity.id };
    if (req.user?.role === 'economic_actor') {
      query.owner = 'economic_actor';
      query.economic_actor_id = req.user.economic_actor_id;
    } else {
      query.owner = 'collectivity';
    }
    const actions = await Action.find(query).sort({ name: 1 });
    const configured = actions.filter((a) => a.excel_worksheetname && ACTION_EMISSIONS_RANGES[a.excel_worksheetname]);

    const emissionsByType = {};
    for (const et of EMISSION_TYPES) emissionsByType[et] = [];

    // Une seule entrée par action (worksheet) : on lit le bloc TOTAL (colonnes E→AQ, offset 4),
    // pas les instances individuelles. On dédoublonne donc par worksheet.
    // Une seule requête Graph pour tous les blocs : chaque appel sans session recharge le classeur
    // côté SharePoint (~6s), donc on lit la plage complète puis on découpe en mémoire.
    const starts = Object.values(ACTION_EMISSIONS_RANGES).map((r) => r.dataStartRow);
    const firstRow = Math.min(...starts);
    const lastRow = Math.max(...starts) + 40;
    let allRows = [];
    if (configured.length) {
      const emResult = await graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(EMISSIONS_WORKSHEET)}/range(address='A${firstRow}:AQ${lastRow}')`);
      allRows = emResult?.values || [];
    }
    const blockRows = (start) => allRows.slice(start - firstRow, start - firstRow + 41).map((row, i) => ({ year: 2010 + i, row })).filter(({ year }) => year <= 2050);

    const seen = new Set();
    for (const action of configured) {
      const worksheetKey = action.excel_worksheetname;
      if (seen.has(worksheetKey)) continue;
      seen.add(worksheetKey);
      const agg = extractAggregation({ type: 'global' }, [], blockRows(ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow));
      for (const [emissionType, emData] of Object.entries(agg.emissions)) {
        emissionsByType[emissionType].push({ code: worksheetKey, name: action.action_parent_name || action.name, yearly: emData.yearlyData });
      }
    }

    // Émissions brutes par indicateur : { initiale, reference, previsionnelle, expost } par action/année.
    // Le front en dérive les gains (situation − référence) pour les indicateurs, le top 5 et le graphe.
    const emissions = {};
    for (const et of EMISSION_TYPES) {
      emissions[et] = { unit: INDICATORS_CONFIG.find((c) => c.key === et)?.unit, actions: emissionsByType[et] };
    }

    res.json({ ok: true, data: { emissions } });
  } catch (error) {
    capture(error);
    res.status(500).json({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/parent_action_aggregation', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    const { collectivity, date_start, date_end } = req.body;
    if (!req.body.action) return res.json({ ok: false, data: { error: 'action is required' } });
    if (!collectivity) return res.json({ ok: false, data: { error: 'collectivity is required' } });
    if (!isApprovedMember(req.user, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    // Fiche relue en base : sa collectivité et son propriétaire ne sont pas pris dans le corps de la requête
    const action = await Action.findById(req.body.action._id);
    if (!action || !isActionInCollectivity(action, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    // Les acteurs économiques ne voient que les résultats de leurs propres actions (vérifié sur la fiche relue en base)
    if (areActionResultsHidden(req.user, action, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    const worksheetKey = action.excel_worksheetname;
    if (!worksheetKey) return res.json({ ok: false, data: { error: 'action has no excel_worksheetname' } });
    if (!ACTION_GAINS_RANGES[worksheetKey]) return res.json({ ok: false, data: { error: `Action '${worksheetKey}' not found in gains configuration` } });

    let aggregationFileId = null;
    if (req.user?.role === 'economic_actor' || (action.type !== 'global' && action.owner === 'economic_actor')) {
      const economicActor = await EconomicActor.findById(req.user?.role === 'economic_actor' ? req.user.economic_actor_id : action.economic_actor_id);
      if (!economicActor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      const actorCollectivity = economicActor.collectivities.find((c) => c.id === (collectivity._id || collectivity.id));
      if (!actorCollectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      aggregationFileId = actorCollectivity.aggregation_excel_file_id;
    }
    if (!aggregationFileId && req.user?.role !== 'economic_actor' && !(action.type !== 'global' && action.owner === 'economic_actor')) {
      aggregationFileId = (await Collectivity.findById(collectivity._id || collectivity.id))?.aggregation_excel_file_id;
    }
    if (!aggregationFileId) return res.json({ ok: false, data: { error: 'No aggregation Excel file configured' } });

    const siteId = await getSiteId();

    const [gainsResult, emResult] = await Promise.all([
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(GAINS_WORKSHEET)}/range(address='A${ACTION_GAINS_RANGES[worksheetKey].dataStartRow}:FU${ACTION_GAINS_RANGES[worksheetKey].dataStartRow + 40}')`),
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(EMISSIONS_WORKSHEET)}/range(address='A${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow}:FU${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow + 40}')`),
    ]);

    const toYearRows = (r) => (r?.values || []).map((row, i) => ({ year: 2010 + i, row })).filter(({ year }) => year <= 2050 && (!date_start || year >= new Date(date_start).getFullYear()) && (!date_end || year <= new Date(date_end).getFullYear()));
    const gainsYearRows = toYearRows(gainsResult);
    const emYearRows = toYearRows(emResult);

    let query = { type: { $ne: 'config' }, collectivity_id: collectivity._id || collectivity.id, action_parent_id: action._id };
    if (req.user.role === 'economic_actor' || (action.type !== 'global' && action.owner === 'economic_actor')) {
      query.owner = 'economic_actor';
      query.economic_actor_id = req.user?.role === 'economic_actor' ? req.user.economic_actor_id : action.economic_actor_id;
    }
    if (!query.owner) query.owner = 'collectivity';
    const actions = await Action.find(query).sort({ name: 1 });
    const aggregations = {};
    for (const a of actions) {
      aggregations[a._id] = extractAggregation(a, gainsYearRows, emYearRows);
    }
    res.json({ ok: true, data: { actions, aggregations } });
  } catch (error) {
    capture(error);
    res.status(500).json({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/compare_actions', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Les acteurs économiques (rôle global ou dans la collectivité ciblée) ne voient aucun résultat calculé
    if (areResultsHidden(req.user, req.body.collectivity?._id || req.body.collectivity?.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    const { collectivity, action_ids, date_start, date_end } = req.body;
    if (!collectivity) return res.json({ ok: false, data: { error: 'collectivity is required' } });
    if (!action_ids?.length) return res.json({ ok: false, data: { error: 'action_ids is required' } });

    if (!isApprovedMember(req.user, collectivity._id || collectivity.id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    // Les fiches comparées : tableau de chaînes d'ObjectId uniquement
    if (hasInvalidIds(req.body, [], ['action_ids'])) return res.status(400).send({ ok: false, code: ERROR_CODES.INVALID_BODY });

    const actions = await Action.find({ _id: { $in: action_ids } });
    if (!actions.length) return res.json({ ok: false, data: { error: 'no actions found' } });
    if (actions.some((a) => !isActionInCollectivity(a, collectivity._id || collectivity.id))) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });

    const worksheetKey = actions[0].excel_worksheetname;
    if (!worksheetKey) return res.json({ ok: false, data: { error: 'action has no excel_worksheetname' } });
    if (!ACTION_GAINS_RANGES[worksheetKey]) return res.json({ ok: false, data: { error: `Action '${worksheetKey}' not found in gains configuration` } });

    const firstAction = actions[0];
    let aggregationFileId = null;
    if (req.user?.role === 'economic_actor' || (firstAction.type !== 'global' && firstAction.owner === 'economic_actor')) {
      const economicActor = await EconomicActor.findById(req.user?.role === 'economic_actor' ? req.user.economic_actor_id : firstAction.economic_actor_id);
      if (!economicActor) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      const actorCollectivity = economicActor.collectivities.find((c) => c.id === (collectivity._id || collectivity.id));
      if (!actorCollectivity) return res.status(404).send({ ok: false, code: ERROR_CODES.NOT_FOUND });
      aggregationFileId = actorCollectivity.aggregation_excel_file_id;
    }
    if (!aggregationFileId && req.user?.role !== 'economic_actor' && !(firstAction.type !== 'global' && firstAction.owner === 'economic_actor')) {
      aggregationFileId = (await Collectivity.findById(collectivity._id || collectivity.id))?.aggregation_excel_file_id;
    }
    if (!aggregationFileId) return res.json({ ok: false, data: { error: 'No aggregation Excel file configured' } });

    const siteId = await getSiteId();

    const [gainsResult, emResult] = await Promise.all([
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(GAINS_WORKSHEET)}/range(address='A${ACTION_GAINS_RANGES[worksheetKey].dataStartRow}:FU${ACTION_GAINS_RANGES[worksheetKey].dataStartRow + 40}')`),
      graphFetchWithSession(aggregationFileId, `/sites/${siteId}/drive/items/${aggregationFileId}/workbook/worksheets/${encodeURIComponent(EMISSIONS_WORKSHEET)}/range(address='A${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow}:FU${ACTION_EMISSIONS_RANGES[worksheetKey].dataStartRow + 40}')`),
    ]);

    const toYearRows = (r) => (r?.values || []).map((row, i) => ({ year: 2010 + i, row })).filter(({ year }) => year <= 2050 && (!date_start || year >= new Date(date_start).getFullYear()) && (!date_end || year <= new Date(date_end).getFullYear()));
    const gainsYearRows = toYearRows(gainsResult);
    const emYearRows = toYearRows(emResult);

    const TYPE_ORDER = { init: 0, ref: 1, expost: 2, prev: 3 };
    const DATA_KEYS = { init: 'initiale', ref: 'reference', expost: 'expost', prev: 'previsionnelle' };
    const GAIN_KEYS = ['ecartRefInit', 'ecartExpostRef', 'ecartPrevRef', 'ecartExpostPrev'];

    const buildBars = (action) => {
      const bars = [];
      if (action.year_init) bars.push({ year: action.year_init, type: 'init' });
      const expostEntries = action.excel_files_expost?.length ? action.excel_files_expost.filter((e) => e.year_expost) : action.year_expost ? [{ year_expost: action.year_expost, year_ref: action.year_ref }] : [];
      const prevEntries = action.exel_files_prev?.length ? action.exel_files_prev.filter((e) => e.year_prev) : action.year_prev ? [{ year_prev: action.year_prev, year_ref: action.year_ref }] : [];
      const addedRef = new Set();
      for (const e of expostEntries) {
        if (e.year_ref && !addedRef.has(e.year_ref)) {
          bars.push({ year: e.year_ref, type: 'ref' });
          addedRef.add(e.year_ref);
        }
        bars.push({ year: e.year_expost, type: 'expost' });
      }
      for (const e of prevEntries) {
        if (e.year_ref && !addedRef.has(e.year_ref)) {
          bars.push({ year: e.year_ref, type: 'ref' });
          addedRef.add(e.year_ref);
        }
        bars.push({ year: e.year_prev, type: 'prev' });
      }
      if (!addedRef.size && action.year_ref) bars.push({ year: action.year_ref, type: 'ref' });
      bars.sort((a, b) => a.year - b.year || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);
      return bars;
    };

    const interpolate = (known, years) => {
      const sorted = [...known.entries()].sort(([a], [b]) => a - b);
      const out = {};
      for (const year of years) {
        const k = known.get(year);
        if (k != null) {
          out[year] = { value: k.value, situationType: k.type, interpolated: false };
          continue;
        }
        let before = null,
          after = null;
        for (const [y, e] of sorted) {
          if (y < year && e.value != null) before = { year: y, value: e.value };
          if (y > year && e.value != null && !after) after = { year: y, value: e.value };
        }
        if (before && after) {
          const v = before.value + ((year - before.year) / (after.year - before.year)) * (after.value - before.value);
          out[year] = { value: Math.round(v * 100) / 100, situationType: null, interpolated: true };
        }
      }
      return out;
    };

    const years = [...new Set([...emYearRows.map((d) => d.year), ...gainsYearRows.map((d) => d.year)])].sort((a, b) => a - b);
    const emissions = {};
    const gains = {};
    const availableYears = {};
    const availableIndicators = new Set();
    const availableGainTypes = new Set();

    for (const action of actions) {
      const agg = extractAggregation(action, gainsYearRows, emYearRows);
      const bars = buildBars(action);
      emissions[action._id] = {};
      gains[action._id] = {};

      for (const [indicator, emData] of Object.entries(agg.emissions)) {
        const byYear = new Map(emData.yearlyData.map((d) => [d.year, d]));
        const known = new Map();
        for (const bar of bars) {
          const row = byYear.get(bar.year);
          const val = row?.[DATA_KEYS[bar.type]];
          if (val != null && val > 0) known.set(bar.year, { value: val, type: bar.type });
        }
        if (!known.size) continue;
        availableIndicators.add(indicator);
        if (!availableYears[indicator]) availableYears[indicator] = new Set();
        for (const y of known.keys()) availableYears[indicator].add(y);
        emissions[action._id][indicator] = interpolate(known, years);
      }

      for (const [indicator, gainsData] of Object.entries(agg.gains)) {
        gains[action._id][indicator] = {};
        const gmap = new Map(gainsData.yearlyData.map((d) => [d.year, d]));
        for (const gainType of GAIN_KEYS) {
          const known = new Map();
          for (const bar of bars) {
            const row = gmap.get(bar.year);
            if (row && row[gainType] !== 0) known.set(bar.year, { value: row[gainType], type: bar.type });
          }
          if (known.size) availableGainTypes.add(gainType);
          gains[action._id][indicator][gainType] = interpolate(known, years);
        }
      }
    }

    const availableYearsOut = {};
    for (const [ind, set] of Object.entries(availableYears)) availableYearsOut[ind] = [...set].sort((a, b) => a - b);

    res.json({
      ok: true,
      data: {
        years,
        emissions,
        gains,
        availableIndicators: [...availableIndicators],
        availableGainTypes: [...availableGainTypes],
        availableYears: availableYearsOut,
      },
    });
  } catch (error) {
    capture(error);
    res.status(500).json({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

router.post('/export', passport.authenticate(['admin', 'user'], { session: false, failWithError: true }), async (req, res) => {
  try {
    // Les acteurs économiques ne voient aucun résultat calculé ; sans collectivité ciblée, refusé dès qu'il est acteur économique quelque part
    if (areResultsHidden(req.user)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    const { fileId } = req.body;
    if (!fileId || typeof fileId !== 'string') return res.json({ ok: false, data: { error: 'fileId is required' } });
    if (req.user.role !== 'admin') {
      // Le fichier doit être celui d'une fiche ou le fichier d'agrégation d'une collectivité dont l'utilisateur est membre
      const action = await Action.findOne({ $or: [{ 'exel_files_prev.excel_file_id': fileId }, { 'excel_files_expost.excel_file_id': fileId }] });
      const collectivity = action ? null : await Collectivity.findOne({ aggregation_excel_file_id: fileId });
      if (!isApprovedMember(req.user, action?.collectivity_id || collectivity?._id)) return res.status(403).send({ ok: false, code: ERROR_CODES.FORBIDDEN });
    }
    const result = await exportExcelFile(fileId);
    res.json({ ok: true, data: result });
  } catch (error) {
    capture(error);
    res.status(500).json({ ok: false, code: ERROR_CODES.SERVER_ERROR });
  }
});

module.exports = router;
