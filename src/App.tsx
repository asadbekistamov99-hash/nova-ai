import React, { useEffect } from 'react';
import { CustomTitlebar } from './components/titlebar/CustomTitlebar';
import { Sidebar } from './components/sidebar/Sidebar';
import { NovaRobot } from './components/robot/NovaRobot';
import { CommandBar } from './components/command/CommandBar';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';
import { AskAiView } from './modules/ask-ai/AskAiView';
import { JarvisView } from './modules/jarvis/JarvisView';
import { ScreenshotAiView, showScreenshot } from './modules/screenshot-ai/ScreenshotAiView';
import { TranslateView } from './modules/translate/TranslateView';
import { RewriteView } from './modules/rewrite/RewriteView';
import { OcrView } from './modules/ocr/OcrView';
import { ClipboardView } from './modules/clipboard/ClipboardView';
import { VoiceTypingView } from './modules/voice/VoiceTypingView';
import { FileAiView } from './modules/file-ai/FileAiView';
import { StudyView } from './modules/study/StudyView';
import { TestView } from './modules/test/TestView';
import { MeetingNotesView } from './modules/meeting/MeetingNotesView';
import { LookView } from './modules/look/LookView';
import { MODULE_LIST } from './components/sidebar/modules';
import { putKept } from './services/useAiTask';
import { NavModule, useNavigation } from './stores/useNavigationStore';
import { updateSettings, useSettings } from './stores/useSettingsStore';
import { addClip, useClips } from './stores/useClipStore';
import { useLanguage } from './stores/useLanguageStore';
import { openFileInModule } from './services/fileForModule';
import { runCommand } from './services/runCommand';
import { startEars, stopEars } from './services/ears';
import { setUpTalk, talking } from './services/talk';
import { setUpReminders } from './services/reminders';
import { setUpNovaBar } from './services/novaBar';
import { setUpSpeech } from './services/localSpeech';
import { setUpCaptions } from './services/captions';
import { RangCards } from './components/RangCards';
import { desktop } from './services/desktop';

export const App: React.FC = () => {
  const { activeModule, navigateTo } = useNavigation();

  const { language } = useLanguage();
  const { settings } = useSettings();
  const { enabled: clipboardHistory } = useClips();

  // Shortcuts, tray actions and clipboard changes reported by the desktop shell
  useEffect(() => {
    const api = desktop();
    if (!api) return;
    const modules: Record<string, NavModule> = {
      screenshot: 'screenshot_ai', voice: 'voice_typing', clipboard: 'clipboard', settings: 'settings',
    };
    const off = [
      api.onGlobalShortcut((name) => modules[name] && navigateTo(modules[name])),
      api.onScreenshot(showScreenshot),
      api.onPrivateMode((privacyMode) => updateSettings({ privacyMode })),
      api.onClipboardText(addClip),
      api.onFileForModule(openFileInModule),
      api.onRunCommand(async (text) => {
        if (text === '@settings' || text === '@models') {
          putKept('settings.tab', text === '@models' ? 'models' : 'notch');
          navigateTo('settings');
        } else if (text.startsWith('@open:')) navigateTo(MODULE_LIST.find((m) => m.id === text.slice(6))?.id ?? 'dashboard');
        else if (text === '@screenshot') {
          const image = await api.captureScreen().catch(() => null);
          if (image) showScreenshot(image);
          navigateTo('screenshot_ai');
        } else runCommand(text);
      }),
    ];
    return () => off.forEach((f) => f());
  }, [navigateTo]);

  useEffect(setUpTalk, []);
  useEffect(() => setUpReminders(talking), []);
  useEffect(setUpCaptions, []);
  useEffect(setUpSpeech, [language]);
  useEffect(setUpNovaBar, []);
  useEffect(() => {
    if (!settings.wakeWord || !desktop()) return;
    startEars();
    return stopEars;
  }, [settings.wakeWord]);

  useEffect(() => desktop()?.onSeen((seen) => document.documentElement.classList.toggle('unseen', !seen)), []);

  useEffect(() => {
    desktop()?.syncSettings({
      language, clipboardHistory, privacyMode: settings.privacyMode, autoStart: settings.autoStart,
      notchEnabled: settings.notchEnabled, notchHideFullscreen: settings.notchHideFullscreen,
      clockEnabled: settings.clockEnabled, clockPlace: settings.clockPlace, cursorShape: settings.cursorShape,
    });
  }, [language, clipboardHistory, settings.privacyMode, settings.autoStart, settings.notchEnabled, settings.notchHideFullscreen, settings.clockEnabled, settings.clockPlace, settings.cursorShape]);

  const renderActiveContent = () => {
    switch (activeModule) {
      case 'ask_ai':
        return <AskAiView />;
      case 'jarvis':
        return <JarvisView />;
      case 'screenshot_ai':
        return <ScreenshotAiView />;
      case 'translate':
        return <TranslateView />;
      case 'rewrite':
        return <RewriteView />;
      case 'ocr':
        return <OcrView />;
      case 'clipboard':
        return <ClipboardView />;
      case 'voice_typing':
        return <VoiceTypingView />;
      case 'file_ai':
        return <FileAiView />;
      case 'study_mode':
        return <StudyView />;
      case 'test_master':
        return <TestView />;
      case 'meeting_notes':
        return <MeetingNotesView />;
      case 'look':
        return <LookView />;
      case 'settings':
        return <Settings />;
      case 'dashboard':
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="relative w-screen h-screen flex flex-col bg-[#040814] text-slate-100 overflow-hidden select-none font-sans">
      {/* Sci-Fi Atmospheric Background */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
        {/* Soft radial nebula gradients: painted once, where blurred circles would be worked out again for every frame */}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle 480px at calc(110% - 325px) calc(-20% + 325px), rgba(37,99,235,.17), rgba(37,99,235,.07) 55%, transparent), radial-gradient(circle 440px at calc(20% + 275px) calc(115% - 275px), rgba(6,182,212,.11), rgba(6,182,212,.045) 55%, transparent), radial-gradient(circle 330px at calc(45% + 200px) calc(35% + 200px), rgba(79,70,229,.11), rgba(79,70,229,.045) 55%, transparent)' }}></div>

        {/* Subtle perspective sci-fi grid overlay */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(0, 229, 255, 0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(0, 229, 255, 0.4) 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        ></div>
      </div>

      <RangCards />

      {/* Top Custom Window Titlebar */}
      <CustomTitlebar />

      {/* Body: Left Sidebar + Central Workstage + Right Animated Robot */}
      <div className="flex-1 flex overflow-hidden z-10">
        {/* Fixed Left Navigation Sidebar */}
        <Sidebar />

        {/* Dynamic Center Workstage */}
        <main className="flex-1 flex flex-col justify-between overflow-hidden relative">
          <div className="flex-1 flex overflow-hidden">
            {/* Active Content Area (Dashboard or Module) */}
            <div className="flex-1 flex overflow-hidden">
              {renderActiveContent()}
            </div>

            {/* Right Side: Animated NOVA AI Robot (Prominent on Dashboard, Companion on Modules) */}
            <div
              className={`transition-all duration-300 flex items-center justify-center shrink-0 ${
                activeModule === 'dashboard'
                  ? 'w-[420px]'
                  : 'w-[300px] border-l border-nova-border/30 bg-[#060e22]/40 hidden xl:flex'
              }`}
            >
              <NovaRobot />
            </div>
          </div>

          {/* Multimodal Bottom Command Bar */}
          <CommandBar />
        </main>
      </div>
    </div>
  );
};

export default App;
