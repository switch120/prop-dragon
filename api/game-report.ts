import {z} from 'zod';

export const key=z.string().regex(/^\d{13}-[0-9a-f-]{36}$/);
const nonnegative=z.number().nonnegative();
const fps=nonnegative.max(100000);
const streak=z.object({samples:z.int().positive(),fromMs:nonnegative,toMs:nonnegative});
const gpuTime=nonnegative.max(60000);
// Revalidate files independently of Desktop. No free-form GPU labels.
const timing=z.object({
  pass:z.enum(['Total',
    'Prepare 3D Scene','Render Shadows','Render OmniLight Shadows','Render Directional/SpotLight Shadows',
    'Render GI','Render GI + Render Directional/SpotLight Shadows (Parallel)','Update Volumetric Fog',
    'Prepare Depth for SSAO/SSIL','Render Opaque Pass','Render Opaque','Render Sky','Render Motion Pass',
    'Render 3D Transparent Pass','Render Transparent','Render Opaque + Transparent + Tonemap',
    'Render Opaque + Transparent','Resolve MSAA','Sub-Surface Scattering','Copy Screen Texture',
    'Depth of Field','Glow','Tonemap','FSR2','TAA','SMAA'
  ]),
  count:z.int().positive(),meanMs:gpuTime,maxMs:gpuTime,peakAtMs:nonnegative
});
export const report=z.object({
  project:z.string(),id:key,start:nonnegative,quick:z.literal(true).optional(),preset:z.string().regex(/^(?:[a-zA-Z][a-zA-Z0-9_-]{0,47}|~[a-f0-9]{24})$/).optional(),
  presetName:z.string().max(48).optional(),
  git:z.object({branch:z.string().max(150),commit:z.string().max(64),dirty:z.boolean()}).optional(),
  outcome:z.enum(['Interrupted','Stopped','Failed','Exited']),exit:z.string().max(20).optional(),
  importMs:nonnegative,playMs:nonnegative,firstSampleMs:nonnegative.optional(),lowAtMs:nonnegative.optional(),
  engine:z.string().regex(/^\d{1,2}\.\d{1,2}(?:\.\d{1,2})?$/).optional(),
  renderer:z.string().regex(/^(Metal|Vulkan|OpenGL|D3D12) (Forward\+|Mobile|Compatibility)$/).optional(),
  gpu:z.array(timing).max(32).optional(),lastSampleMs:nonnegative.optional(),maxGapMs:nonnegative.optional(),
  recent:z.array(fps).max(30).optional(),slow30:streak.optional(),slow60:streak.optional(),
  mean:fps.optional(),min:fps.optional(),fps:fps.optional(),samples:nonnegative,
  below30:nonnegative,below60:nonnegative,series:z.array(fps).max(601),stride:nonnegative,
  warnings:nonnegative,errors:nonnegative,
  issues:z.array(z.object({type:z.enum(['WARNING','ERROR','SCRIPT ERROR']),phase:z.enum(['running','importing']),
    atMs:nonnegative,location:z.string().max(185).optional()})).max(20)
});
export type GameReport=z.infer<typeof report>;
