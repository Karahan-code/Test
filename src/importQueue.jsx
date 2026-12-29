import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './i18n';
import { playComplete } from './sound';
import { uid } from './utils';

const ImportQueueContext = createContext(null);
export const useImportQueue = () => useContext(ImportQueueContext);

export function countMissingEnrich(questions) {
  return (questions || []).filter(
    (q) =>
      q.text &&
      q.options?.length >= 2 &&
      (!q.hint || !q.explanation || !q.correct || q.options.some((o) => !o.explanation))
  ).length;
}

export function ImportQueueProvider({ children }) {
  const { api, aiConfig, aiEnabled, settings, actions, t, toast } = useApp();
  const [jobs, setJobs] = useState([]);
  const [enrichJobs, setEnrichJobs] = useState({}); // { [testId]: { jobId, testId, testName, done, total } }
  const jobsRef = useRef([]);
  jobsRef.current = jobs;
  const enrichRef = useRef({});
  enrichRef.current = enrichJobs;

  // Subscribe to main-process pdf:progress events
  useEffect(() => {
    if (typeof api.onPdfProgress !== 'function') return;
    return api.onPdfProgress((info) => {
      if (!info?.jobId) return;
      setJobs((prev) =>
        prev.map((j) =>
          j.id === info.jobId && j.status === 'running'
            ? {
                ...j,
                stage: info.stage || j.stage,
                progress: {
                  current: info.current ?? j.progress?.current ?? 0,
                  total: info.total ?? j.progress?.total ?? 1,
                  done: info.done ?? j.progress?.done ?? 0,
                },
              }
            : j
        )
      );
    });
  }, [api]);

  // Subscribe to main-process ai:progress events for background test enrichment
  useEffect(() => {
    if (typeof api.onAiProgress !== 'function') return;
    return api.onAiProgress((info) => {
      if (!info?.jobId) return;
      setEnrichJobs((prev) => {
        const entry = Object.values(prev).find((e) => e.jobId === info.jobId);
        if (!entry) return prev;
        return {
          ...prev,
          [entry.testId]: {
            ...entry,
            done: info.done ?? entry.done,
            total: info.total ?? entry.total,
          },
        };
      });
    });
  }, [api]);

  const enqueueFile = useCallback(
    async (file, { folderId = null, mode: forcedMode } = {}) => {
      if (!file) return null;
      if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
        toast(t('onlyPdf'));
        return null;
      }
      const mode = forcedMode || (settings.parseMode === 'ai' && aiEnabled ? 'ai' : 'local');
      const jobId = uid();
      const sourcePdfPath = api.getFilePath?.(file) || '';
      const job = {
        id: jobId,
        fileName: file.name,
        file,
        sourcePdfPath,
        folderId: folderId || null,
        mode,
        status: 'running',
        stage: mode === 'ai' ? 'ai_extract' : 'reading',
        progress: { current: 0, total: 1, done: 0 },
        result: null,
        error: '',
        createdAt: Date.now(),
      };

      setJobs((prev) => [job, ...prev]);
      toast(t('backgroundImportStarted', { name: file.name }));

      (async () => {
        try {
          const data = await file.arrayBuffer();
          const res = await api.parsePdf({
            jobId,
            data,
            fileName: file.name,
            mode,
            ai: mode === 'ai' ? aiConfig : null,
            includeEnrich: mode === 'ai',
          });
          if (res?.cancelled) {
            setJobs((prev) => prev.filter((j) => j.id !== jobId));
            return;
          }
          if (!res?.ok) {
            const msg =
              res?.error === 'empty_pdf'
                ? t('errEmptyPdf')
                : `${t('errParse')} ${res?.detail || ''}`.trim();
            setJobs((prev) =>
              prev.map((j) => (j.id === jobId ? { ...j, status: 'error', error: msg } : j))
            );
            return;
          }
          setJobs((prev) =>
            prev.map((j) => (j.id === jobId ? { ...j, status: 'ready', result: res } : j))
          );
          playComplete();
          toast(t('importReadyToast', { name: res.title || file.name.replace(/\.pdf$/i, '') }));
        } catch (err) {
          if (!jobsRef.current.some((j) => j.id === jobId)) return;
          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? { ...j, status: 'error', error: `${t('errParse')} ${err.message || ''}`.trim() }
                : j
            )
          );
        }
      })();

      return jobId;
    },
    [api, aiConfig, aiEnabled, settings.parseMode, t, toast]
  );

  const enqueueBuffer = useCallback(
    async ({ data, fileName, sourcePdfPath = '', folderId = null, mode: forcedMode } = {}) => {
      if (!data || !fileName) return null;
      const mode = forcedMode || (settings.parseMode === 'ai' && aiEnabled ? 'ai' : 'local');
      const jobId = uid();
      const job = {
        id: jobId,
        fileName,
        file: null,
        sourcePdfPath,
        folderId: folderId || null,
        mode,
        status: 'running',
        stage: mode === 'ai' ? 'ai_extract' : 'reading',
        progress: { current: 0, total: 1, done: 0 },
        result: null,
        error: '',
        createdAt: Date.now(),
      };

      setJobs((prev) => [job, ...prev]);
      toast(t('backgroundImportStarted', { name: fileName }));

      (async () => {
        try {
          const res = await api.parsePdf({
            jobId,
            data,
            fileName,
            mode,
            ai: mode === 'ai' ? aiConfig : null,
            includeEnrich: mode === 'ai',
          });
          if (res?.cancelled) {
            setJobs((prev) => prev.filter((j) => j.id !== jobId));
            return;
          }
          if (!res?.ok) {
            const msg =
              res?.error === 'empty_pdf'
                ? t('errEmptyPdf')
                : `${t('errParse')} ${res?.detail || ''}`.trim();
            setJobs((prev) =>
              prev.map((j) => (j.id === jobId ? { ...j, status: 'error', error: msg } : j))
            );
            return;
          }
          setJobs((prev) =>
            prev.map((j) => (j.id === jobId ? { ...j, status: 'ready', result: res } : j))
          );
          playComplete();
          toast(t('importReadyToast', { name: res.title || fileName.replace(/\.pdf$/i, '') }));
        } catch (err) {
          if (!jobsRef.current.some((j) => j.id === jobId)) return;
          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? { ...j, status: 'error', error: `${t('errParse')} ${err.message || ''}`.trim() }
                : j
            )
          );
        }
      })();

      return jobId;
    },
    [api, aiConfig, aiEnabled, settings.parseMode, t, toast]
  );

  const enqueueTestEnrich = useCallback(
    async (test, { mode = 'missing', onOpenSettings } = {}) => {
      if (!test?.questions?.length) return null;
      if (!aiEnabled) {
        toast(t('aiNotConfigured'), {
          actionLabel: t('openSettings'),
          onAction: onOpenSettings,
        });
        return null;
      }
      if (enrichRef.current[test.id]) return enrichRef.current[test.id].jobId;

      const overwrite = mode === 'all';
      const targets = overwrite
        ? test.questions.filter((q) => q.text && q.options?.length >= 2)
        : test.questions.filter(
            (q) =>
              q.text &&
              q.options?.length >= 2 &&
              (!q.hint || !q.explanation || !q.correct || q.options.some((o) => !o.explanation))
          );

      if (!targets.length) {
        toast(t('aiAllPresent'));
        return null;
      }

      const jobId = uid();
      setEnrichJobs((prev) => ({
        ...prev,
        [test.id]: { jobId, testId: test.id, testName: test.name, done: 0, total: targets.length },
      }));
      toast(t('aiEnrichStarted', { name: test.name }));

      (async () => {
        try {
          const res = await api.aiEnrich({ ai: aiConfig, questions: targets, jobId });
          if (res?.cancelled) return;
          if (!res?.ok) {
            toast(t('aiFailed', { msg: String(res?.error || 'Error').slice(0, 160) }));
            return;
          }
          actions.mergeEnrichedQuestions(test.id, res.items || [], { overwrite });
          playComplete();
          toast(t('aiEnrichFinished', { name: test.name, n: (res.items || []).length }));
        } catch (err) {
          if (enrichRef.current[test.id]?.jobId === jobId) {
            toast(t('aiFailed', { msg: String(err.message || err).slice(0, 160) }));
          }
        } finally {
          setEnrichJobs((prev) => {
            if (prev[test.id]?.jobId !== jobId) return prev;
            const next = { ...prev };
            delete next[test.id];
            return next;
          });
        }
      })();

      return jobId;
    },
    [api, aiConfig, aiEnabled, actions, t, toast]
  );

  const cancelEnrichJob = useCallback(
    async (testId) => {
      const entry = enrichRef.current[testId];
      if (!entry) return;
      setEnrichJobs((prev) => {
        const next = { ...prev };
        delete next[testId];
        return next;
      });
      toast(t('aiEnrichCancelled', { name: entry.testName }));
      try {
        await api.cancelPdfJob?.(entry.jobId);
      } catch {
        // non-fatal
      }
    },
    [api, t, toast]
  );

  const cancelJob = useCallback(
    async (jobId) => {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      try {
        await api.cancelPdfJob?.(jobId);
      } catch {
        // non-fatal
      }
    },
    [api]
  );

  const removeJob = useCallback((jobId) => {
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  const runningCount = useMemo(() => jobs.filter((j) => j.status === 'running').length, [jobs]);
  const readyCount = useMemo(() => jobs.filter((j) => j.status === 'ready').length, [jobs]);
  const enrichCount = useMemo(() => Object.keys(enrichJobs).length, [enrichJobs]);

  const value = useMemo(
    () => ({
      jobs,
      enrichJobs,
      runningCount,
      readyCount,
      enrichCount,
      enqueueFile,
      enqueueBuffer,
      enqueueTestEnrich,
      cancelEnrichJob,
      cancelJob,
      removeJob,
    }),
    [jobs, enrichJobs, runningCount, readyCount, enrichCount, enqueueFile, enqueueBuffer, enqueueTestEnrich, cancelEnrichJob, cancelJob, removeJob]
  );

  return <ImportQueueContext.Provider value={value}>{children}</ImportQueueContext.Provider>;
}
