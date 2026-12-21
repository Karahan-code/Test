import { useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { QuestionsEditor } from '../components/QuestionEditor';
import { PdfCropModal } from '../components/PdfCropModal';
import { IconArrowLeft } from '../components/Icons';
import { cleanQuestion, isQuestionValid } from '../utils';

export function TestEditorView({ test, nav, onClose }) {
  const { c, t, actions, toast } = useApp();
  const [name, setName] = useState(test.name);
  const [questions, setQuestions] = useState(test.questions);
  const [sourcePdfPath, setSourcePdfPath] = useState(test.sourcePdfPath || '');
  const [cropTargetId, setCropTargetId] = useState(null);

  const save = () => {
    const cleaned = questions
      .map(cleanQuestion)
      .filter((q) => q.text && (q.isCancelled ? q.options.length >= 1 : q.options.length >= 2));
    if (!cleaned.some(isQuestionValid)) {
      toast(t('needAtLeast'));
      return;
    }
    actions.updateTest(test.id, {
      name: name.trim() || test.name,
      questions: cleaned,
      sourcePdfPath,
    });
    toast(t('saved'));
    onClose();
  };

  const cropQ = cropTargetId ? questions.find((x) => x.id === cropTargetId) : null;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-8 pb-3 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          {nav ? (
            <NavButtons nav={nav} />
          ) : (
            <button onClick={onClose} className={`rounded-full p-2 ${c.ghostBtn}`} title={t('back')}>
              <IconArrowLeft size={18} />
            </button>
          )}
          <h1 className={`truncate text-2xl font-bold tracking-tight ${c.text}`}>{t('editQuestions')}</h1>
        </div>
        <TopControls />
      </header>
      <div className="flex-1 overflow-y-auto px-8 pb-6">
        <div className="mx-auto max-w-3xl space-y-4">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('testName')}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
            />
          </div>
          <QuestionsEditor
            questions={questions}
            setQuestions={setQuestions}
            onOpenPdfCrop={(q) => setCropTargetId(q.id)}
          />
        </div>
      </div>
      <div className={`flex justify-end gap-3 border-t px-8 py-4 ${c.border} ${c.bg}`}>
        <Btn kind="outline" onClick={onClose}>
          {t('cancel')}
        </Btn>
        <Btn onClick={save}>{t('saveChanges')}</Btn>
      </div>

      {cropQ && (
        <PdfCropModal
          filePath={sourcePdfPath}
          initialPageIndex={cropQ.sourcePageIndex ?? 0}
          question={cropQ}
          onRelinkPdf={(newPath) => {
            setSourcePdfPath(newPath);
            actions.updateTest(test.id, { sourcePdfPath: newPath });
          }}
          onAttachImage={(tg, dataUrl) => {
            setQuestions((prev) =>
              prev.map((x) => {
                if (x.id !== cropQ.id) return x;
                if (tg === 'question') return { ...x, questionImage: dataUrl };
                return { ...x, optionImages: { ...(x.optionImages || {}), [tg]: dataUrl } };
              })
            );
          }}
          onRemoveImage={(tg) => {
            setQuestions((prev) =>
              prev.map((x) => {
                if (x.id !== cropQ.id) return x;
                if (tg === 'question') return { ...x, questionImage: '' };
                const nextOpts = { ...(x.optionImages || {}) };
                delete nextOpts[tg];
                return { ...x, optionImages: nextOpts };
              })
            );
          }}
          onClose={() => setCropTargetId(null)}
        />
      )}
    </div>
  );
}
