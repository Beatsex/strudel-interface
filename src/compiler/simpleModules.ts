import type { ParamName } from '../types/moduleParams';
import type { PatchNodeType } from '../types/project';

/**
 * One Strudel call per parameter: the method, or a template with `$` for the value. With `neutral` the call is
 * left out while the parameter has that value, because the sound is the same without it.
 */
interface Call {
  param: ParamName;
  method: string;
  neutral?: number | string | boolean;
}
/** Calls that only matter together; all are left out while `gate` is 0. */
interface Group {
  gate?: ParamName;
  calls: Call[];
}

const call = (param: ParamName, method: string, neutral?: Call['neutral']): Call => ({ param, method, neutral });

/** Modules that are nothing but a row of Strudel calls. */
export const SIMPLE_MODULES: Partial<Record<PatchNodeType, Group[]>> = {
  compressor: [
    {
      calls: [
        call('compThreshold', 'compressor'),
        call('compRatio', 'compressorRatio'),
        call('compKnee', 'compressorKnee'),
        call('compAttack', 'compressorAttack'),
        call('compRelease', 'compressorRelease'),
        call('compGain', 'postgain', 1),
      ],
    },
  ],
  level: [{ calls: [call('noteLength', 'clip', 1), call('levelVelocity', '.mul(velocity($))', 1), call('levelPost', 'postgain', 1)] }],
  pitchMotion: [
    {
      gate: 'pmAmount',
      calls: [
        call('pmAmount', 'penv'),
        call('pmAttack', 'pattack'),
        call('pmDecay', 'pdecay'),
        call('pmSustain', 'psustain'),
        call('pmRelease', 'prelease'),
        call('pmCurve', 'pcurve', 'linear'),
      ],
    },
    { gate: 'pmVibDepth', calls: [call('pmVibRate', 'vib'), call('pmVibDepth', 'vibmod')] },
  ],
  fmStack: [
    { gate: 'op1Amount', calls: [call('op1Amount', 'fm'), call('op1Ratio', 'fmh'), call('op1Wave', 'fmwave', 'sine'), call('op1Attack', 'fmattack', 0)] },
    { gate: 'op2Amount', calls: [call('op2Amount', 'fm2'), call('op2Ratio', 'fmh2'), call('op2Wave', 'fmwave2', 'sine')] },
    { gate: 'op3Amount', calls: [call('op3Amount', 'fm3'), call('op3Ratio', 'fmh3'), call('op3Wave', 'fmwave3', 'sine')] },
  ],
  wavetable: [
    { calls: [call('wtPos', 'wt')] },
    { gate: 'wtEnv', calls: [call('wtEnv', 'wtenv'), call('wtAttack', 'wtattack'), call('wtDecay', 'wtdecay'), call('wtSustain', 'wtsustain')] },
    { gate: 'wtDepth', calls: [call('wtRate', 'wtsync'), call('wtDepth', 'wtdepth'), call('wtShape', 'wtshape')] },
    { calls: [call('warpMode', 'warpmode', 'none'), call('warpAmount', 'warp', 0)] },
    { gate: 'warpDepth', calls: [call('warpRate', 'warpsync'), call('warpDepth', 'warpdepth')] },
  ],
  zzfx: [
    {
      calls: [
        call('zSlide', 'slide', 0),
        call('zJump', 'pitchJump', 0),
        call('zJumpTime', 'pitchJumpTime', 0),
        call('zNoise', 'znoise', 0),
        call('zMod', 'zmod', 0),
        call('zCrush', 'zcrush', 0),
        call('zEcho', 'zdelay', 0),
        call('zCurve', 'curve', 1),
        call('zRandom', 'zrand', 0),
      ],
    },
  ],
};
