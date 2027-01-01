import type React from 'react';
import { BrainCircuit, Crop, ClipboardList, FileText, GraduationCap, Languages, ListChecks, MessageSquare, Mic, Palette, PenTool, ScanText, Users } from 'lucide-react';
import { NavModule } from '../../stores/useNavigationStore';

interface ModuleItem {
  id: NavModule;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const MODULE_LIST: ModuleItem[] = [
  { id: 'ask_ai', labelKey: 'modules.ask_ai', icon: MessageSquare },
  { id: 'jarvis', labelKey: 'modules.jarvis', icon: BrainCircuit },
  { id: 'screenshot_ai', labelKey: 'modules.screenshot_ai', icon: Crop },
  { id: 'translate', labelKey: 'modules.translate', icon: Languages },
  { id: 'rewrite', labelKey: 'modules.rewrite', icon: PenTool },
  { id: 'ocr', labelKey: 'modules.ocr', icon: ScanText },
  { id: 'clipboard', labelKey: 'modules.clipboard', icon: ClipboardList },
  { id: 'voice_typing', labelKey: 'modules.voice_typing', icon: Mic },
  { id: 'file_ai', labelKey: 'modules.file_ai', icon: FileText },
  { id: 'study_mode', labelKey: 'modules.study_mode', icon: GraduationCap },
  { id: 'test_master', labelKey: 'modules.test_master', icon: ListChecks },
  { id: 'meeting_notes', labelKey: 'modules.meeting_notes', icon: Users },
  { id: 'look', labelKey: 'modules.look', icon: Palette },
];
