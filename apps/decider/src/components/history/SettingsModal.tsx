import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Bell,
  Check,
  Download,
  RotateCcw,
  Settings,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { useDecisions } from '../../context/DecisionContext';
import { playTimerChime } from '../../engine/focusEngine';
import type { TimerSettings } from '../../types/decision';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const {
    timerSettings,
    updateTimerSettings,
    exportJson,
    importJson,
    resetPersonalData,
  } = useDecisions();

  const [draft, setDraft] = useState<TimerSettings>(timerSettings);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [dataMessage, setDataMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmResetStep, setConfirmResetStep] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(timerSettings);
      setSavedBanner(null);
      setDataMessage(null);
      setConfirmResetStep(false);
    }
  }, [isOpen, timerSettings]);

  if (!isOpen) return null;

  const updateNumberField = (key: keyof TimerSettings, value: string, min: number, max: number) => {
    const parsed = Number(value);
    if (Number.isNaN(parsed)) return;
    setDraft((prev) => ({
      ...prev,
      [key]: Math.min(max, Math.max(min, Math.round(parsed))),
    }));
  };

  const handleToggleNotifications = async () => {
    const next = !draft.notificationsEnabled;
    if (next && typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          setDataMessage({
            tone: 'error',
            text: 'Browser notifications were not granted. You can enable them in browser site settings.',
          });
          setDraft((prev) => ({ ...prev, notificationsEnabled: false }));
          return;
        }
      } catch {
        // Ignore if Notification API is restricted
      }
    }
    setDraft((prev) => ({ ...prev, notificationsEnabled: next }));
  };

  const handleSaveTimerSettings = async () => {
    await updateTimerSettings(draft);
    setSavedBanner('Timer settings saved.');
    window.setTimeout(() => setSavedBanner(null), 2500);
  };

  const handleExport = async () => {
    try {
      const json = await exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `decider-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDataMessage({ tone: 'success', text: 'JSON backup exported.' });
    } catch {
      setDataMessage({ tone: 'error', text: 'Failed to export JSON backup.' });
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importJson(text);
      setDataMessage({
        tone: 'success',
        text: 'Backup imported into your Personal workspace.',
      });
    } catch {
      setDataMessage({
        tone: 'error',
        text: 'Invalid backup file. Please choose a valid Decider JSON export.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetPersonal = async () => {
    if (!confirmResetStep) {
      setConfirmResetStep(true);
      return;
    }
    await resetPersonalData();
    setConfirmResetStep(false);
    setDataMessage({ tone: 'success', text: 'Personal workspace has been cleared.' });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Workspace &amp; Timer Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize Pomodoro cadence and manage your local-first data.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {/* Section 1: Pomodoro & Timer Settings */}
          <section className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pomodoro &amp; Timer Settings
            </h3>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <label className="space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Focus (mins)
                </span>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={draft.focusMinutes}
                  onChange={(e) => updateNumberField('focusMinutes', e.target.value, 5, 90)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Pulse check (mins)
                </span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={draft.snapMinutes}
                  onChange={(e) => updateNumberField('snapMinutes', e.target.value, 1, 15)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Short Break (mins)
                </span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={draft.shortBreakMinutes}
                  onChange={(e) => updateNumberField('shortBreakMinutes', e.target.value, 1, 30)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Long Break (mins)
                </span>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={draft.longBreakMinutes}
                  onChange={(e) => updateNumberField('longBreakMinutes', e.target.value, 5, 60)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Long Break Interval
                </span>
                <input
                  type="number"
                  min={2}
                  max={8}
                  value={draft.longBreakInterval}
                  onChange={(e) => updateNumberField('longBreakInterval', e.target.value, 2, 8)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            {/* Sound Chime & Notifications Toggles */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Sound Chime
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Play a soft bell when a focus or break block completes.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playTimerChime()}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Test Chime
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.soundEnabled}
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                      draft.soundEnabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                        draft.soundEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center gap-2.5">
                  <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Browser Notifications
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Notify you when a timer finishes while in another tab.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.notificationsEnabled}
                  onClick={handleToggleNotifications}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                    draft.notificationsEnabled
                      ? 'bg-emerald-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      draft.notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              {savedBanner ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3.5 w-3.5" />
                  {savedBanner}
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={handleSaveTimerSettings}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
              >
                Save Timer Settings
              </button>
            </div>
          </section>

          {/* Section 2: Local Data Sovereignty */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Local Data Sovereignty
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                All data lives locally in your browser. Export or restore a JSON backup anytime.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON Backup
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON Backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            {/* 2-Step Reset Personal Workspace */}
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.05] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                    Reset Personal Workspace
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Permanently clears all items and calibration logs in your Personal workspace.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {confirmResetStep && (
                    <button
                      type="button"
                      onClick={() => setConfirmResetStep(false)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleResetPersonal}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      confirmResetStep
                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                        : 'border border-rose-500/40 bg-white text-rose-700 hover:bg-rose-50 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/60'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {confirmResetStep ? 'Confirm Permanent Reset' : 'Reset Personal Workspace'}
                  </button>
                </div>
              </div>
            </div>

            {dataMessage && (
              <p
                className={`text-xs font-medium ${
                  dataMessage.tone === 'success'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {dataMessage.text}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
