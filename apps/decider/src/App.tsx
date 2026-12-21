import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  ArrowLeft,
  Compass,
  FlaskConical,
  Moon,
  RotateCcw,
  Settings,
  Sun,
  Timer,
} from 'lucide-react';
import { useDecisions } from './context/DecisionContext';
import { computeUnifiedAnalytics } from './engine/analyticsEngine';
import { FocusWorkspace } from './components/focus/FocusWorkspace';
import { LabWorkspace } from './components/lab/LabWorkspace';
import { HistoryWorkspace } from './components/history/HistoryWorkspace';
import { OutcomeCheckInModal } from './components/history/OutcomeCheckInModal';
import { SettingsModal } from './components/history/SettingsModal';
import type { ActiveTab, WorkspaceId } from './types/decision';

const NAV_ITEMS: { id: ActiveTab; label: string; shortLabel: string; shortcut: string; icon: typeof Timer }[] = [
  { id: 'focus', label: 'Focus & Queue', shortLabel: 'Focus', shortcut: '1', icon: Timer },
  { id: 'lab', label: 'Analytics Lab', shortLabel: 'Lab', shortcut: '2', icon: FlaskConical },
  { id: 'history', label: 'History Log', shortLabel: 'History', shortcut: '3', icon: Archive },
];

const WORKSPACES: { id: WorkspaceId; label: string; shortLabel: string }[] = [
  { id: 'personal', label: 'My Today', shortLabel: 'My Today' },
  { id: 'demo-dave', label: 'Demo: Dave', shortLabel: 'Dave' },
  { id: 'demo-maya', label: 'Demo: Maya', shortLabel: 'Maya' },
];

export default function App() {
  const {
    workspaceId,
    setWorkspaceId,
    resetCurrentDemo,
    isLoading,
    activeTab,
    setActiveTab,
    items,
    calibrations,
    pendingTagProposals,
    theme,
    toggleTheme,
  } = useDecisions();

  const [settingsOpen, setSettingsOpen] = useState(false);

  const summary = useMemo(
    () => computeUnifiedAnalytics(items, calibrations),
    [items, calibrations],
  );

  // Guarded keyboard shortcuts (1-3)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '1') setActiveTab('focus');
      else if (e.key === '2') setActiveTab('lab');
      else if (e.key === '3') setActiveTab('history');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-3 text-sm font-medium">
          <Activity className="w-5 h-5 animate-pulse text-emerald-500" />
          Loading local focus & decision workspace...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors">
      {/* Sandbox Isolation Banner */}
      {workspaceId !== 'personal' && (
        <div className="bg-indigo-600/10 dark:bg-indigo-500/15 border-b border-indigo-500/25 px-4 py-2 text-xs sm:text-sm text-indigo-800 dark:text-indigo-200">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              Viewing{' '}
              <strong>
                {workspaceId === 'demo-dave'
                  ? "Dave's 30-Day Pomodoro + Paralysis Sandbox"
                  : "Maya's 30-Day Pomodoro + Reactive Pivot Sandbox"}
              </strong>{' '}
              — isolated from your personal IndexedDB workspace.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetCurrentDemo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo
              </button>
              <button
                type="button"
                onClick={() => setWorkspaceId('personal')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition-colors cursor-pointer"
              >
                Switch to My Today
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Pomofocus-Inspired Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand & Back to MindArcade */}
          <div className="flex items-center gap-2.5">
            <a
              href="/"
              title="Back to MindArcade"
              aria-label="Back to MindArcade"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">MindArcade</span>
            </a>
            <button
              type="button"
              onClick={() => setActiveTab('focus')}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-emerald-500/15 border border-slate-800 dark:border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold tracking-tight text-slate-900 dark:text-white leading-none">
                  Decider
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block mt-0.5">
                  Focus & Decision Calibration
                </div>
              </div>
            </button>
          </div>

          {/* Desktop 3-View Nav */}
          <nav aria-label="Primary workspaces" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.id === 'lab' && pendingTagProposals.length > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full tabular-nums font-semibold bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                      {pendingTagProposals.length}
                    </span>
                  )}
                  {item.id === 'history' && summary.dueCheckInsCount > 0 && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded-full tabular-nums font-semibold bg-amber-500/20 text-amber-700 dark:text-amber-300">
                      {summary.dueCheckInsCount} due
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Workspace Switcher & Utilities */}
          <div className="flex items-center gap-2">
            <div
              className="flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800"
              role="group"
              aria-label="Workspace selector"
            >
              {WORKSPACES.map((ws) => {
                const active = workspaceId === ws.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => setWorkspaceId(ws.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="hidden sm:inline">{ws.label}</span>
                    <span className="sm:hidden">{ws.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Settings"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-12">
        {activeTab === 'focus' && <FocusWorkspace />}
        {activeTab === 'lab' && <LabWorkspace />}
        {activeTab === 'history' && <HistoryWorkspace />}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-2.5 text-xs font-medium ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{item.shortLabel}</span>
                {item.id === 'lab' && pendingTagProposals.length > 0 && (
                  <span className="absolute top-1.5 right-8 w-2 h-2 rounded-full bg-indigo-500" />
                )}
                {item.id === 'history' && summary.dueCheckInsCount > 0 && (
                  <span className="absolute top-1.5 right-8 w-2 h-2 rounded-full bg-amber-500" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Global Modals */}
      <OutcomeCheckInModal />
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
