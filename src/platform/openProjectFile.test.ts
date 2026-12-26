import { describe, expect, it, vi } from 'vitest';
import { gzipSync } from 'node:zlib';
import { readLiveFolder } from './openProjectFile';
import type { PickedFile } from './readFolder';

const v = (tag: string, value: string | number | boolean) => `<${tag} Value="${value}" />`;
const manual = (tag: string, value: number) => `<${tag}><LomId Value="0" />${v('Manual', value)}</${tag}>`;
const note = `<MidiNoteEvent Time="0" Duration="1" Velocity="127" IsEnabled="true" NoteId="1" />`;
const clip = `<MidiClip Id="0" Time="0">${v('CurrentStart', 0)}${v('CurrentEnd', 4)}<Loop>${v('LoopStart', 0)}${v('LoopEnd', 4)}${v('StartRelative', 0)}${v('LoopOn', true)}</Loop>${v('Disabled', false)}<Notes><KeyTracks><KeyTrack Id="0"><Notes>${note}</Notes>${v('MidiKey', 60)}</KeyTrack></KeyTracks></Notes></MidiClip>`;
const ref = `<FileRef><RelativePathType Value="3" /><RelativePath Value="Samples/x.wav" /><Path Value="/Users/someone/Samples/x.wav" /><OriginalFileSize Value="7" /></FileRef>`;
const devices = `<OriginalSimpler><Player><MultiSampleMap><SampleParts><MultiSamplePart><SampleRef>${ref}</SampleRef></MultiSamplePart></SampleParts></MultiSampleMap></Player></OriginalSimpler>`;
const track = `<MidiTrack Id="9"><Name>${v('EffectiveName', 'Lead')}</Name>${v('TrackGroupId', -1)}<DeviceChain><Mixer>${manual('Volume', 1)}${manual('Pan', 0)}${manual('Speaker', 1)}</Mixer><MainSequencer><ClipSlotList /><ClipTimeable><ArrangerAutomation><Events>${clip}</Events></ArrangerAutomation></ClipTimeable></MainSequencer><DeviceChain><Devices>${devices}</Devices></DeviceChain></DeviceChain></MidiTrack>`;
const setBytes = new Uint8Array(gzipSync(`<?xml version="1.0" encoding="UTF-8"?>\n<Ableton Creator="Ableton Live 11.3.3"><LiveSet><Tracks>${track}</Tracks><MasterTrack><DeviceChain><Mixer>${manual('TimeSignature', 201)}${manual('Tempo', 120)}</Mixer></DeviceChain></MasterTrack></LiveSet></Ableton>`));

const picked = (path: string, bytes: Uint8Array = new Uint8Array(7)): PickedFile =>
  ({ path, size: bytes.length, read: async () => new Blob([bytes as BlobPart]) });

describe('readLiveFolder', () => {
  it('asks which Set to import when there are several, and imports nothing when cancelled (RF5)', async () => {
    const choose = vi.fn().mockResolvedValue(null);
    expect(await readLiveFolder([picked('P/A.als', setBytes), picked('P/B.als', setBytes)], choose)).toBeNull();
    expect(choose).toHaveBeenCalledWith(['P/A.als', 'P/B.als']);
  });
  it('says when a folder holds no Live Set', async () => {
    expect(await readLiveFolder([picked('P/Backup/A.als', setBytes)], vi.fn())).toEqual({ error: 'This folder holds no Live Set (.als)' });
  });
  it('passes the folder to the reader, without asking for a single Set', async () => {
    const choose = vi.fn();
    const result = await readLiveFolder([picked('P/Song.als', setBytes), picked('P/Samples/x.wav')], choose);
    expect(result).toMatchObject({ midi: { files: ['P/Samples/x.wav'] } });
    expect(choose).not.toHaveBeenCalled();
  });
});
