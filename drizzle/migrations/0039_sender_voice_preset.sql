-- Vox voice for each sender: a preset id from src/components/event/voicePresets.ts.
ALTER TABLE public.senders
  ADD COLUMN IF NOT EXISTS voice_preset text;
