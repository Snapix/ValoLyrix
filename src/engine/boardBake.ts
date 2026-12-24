import type { BakedBoard, BakedBoardSceneClip, BakedBoardWordClip, Project } from '../types/project';

export function createBakedBoard(project: Project, createdAt = Date.now()): BakedBoard {
  const board = project.board;
  const orderedCamera = [...board.cameraKeyframes].sort((a, b) => a.time - b.time);
  const sceneStarts = board.scenes.map((scene, index) => {
    const camera = orderedCamera.find((key) => key.sceneId === scene.id) ?? orderedCamera[index];
    return camera?.time ?? (board.scenes.length > 0 ? project.duration * index / board.scenes.length : 0);
  });
  const scenes: BakedBoardSceneClip[] = board.scenes.map((scene, index) => {
    const start = sceneStarts[index];
    const nextStart = sceneStarts[index + 1] ?? project.duration;
    return {
      id: `baked-${scene.id}`,
      sceneId: scene.id,
      start,
      duration: Math.max(0, nextStart - start),
      scene: { ...scene, wordIds: [...scene.wordIds] },
      transition: 'cut',
      transitionDuration: index < board.scenes.length - 1 ? 0.5 : 0,
    };
  });

  const sourceWords = new Map(
    project.tracks.filter((track) => track.type === 'text').flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)),
  );
  const words: BakedBoardWordClip[] = [];
  for (const [wordId, state] of Object.entries(board.wordStates)) {
    if (!state.enabled || !state.sceneId) continue;
    const source = sourceWords.get(wordId);
    if (!source || !board.scenes.some((scene) => scene.id === state.sceneId)) continue;
    words.push({
      id: `baked-${wordId}`,
      wordId,
      lineId: source.lineId ?? '',
      text: source.text ?? source.name,
      start: source.start,
      end: source.start + source.duration,
      sceneId: state.sceneId,
      x: state.x,
      y: state.y,
      scale: state.scale ?? 1,
      rotation: state.rotation ?? 0,
      layerMode: state.layerMode ?? 'front',
      style: { ...state.style },
    });
  }

  return {
    version: 1,
    audio: { volume: 1, offset: 0 },
    createdAt,
    sourceFingerprint: JSON.stringify({ scenes: board.scenes, cameraKeyframes: board.cameraKeyframes, wordStates: board.wordStates }),
    scenes,
    words,
    cameraKeyframes: orderedCamera.map((key) => {
      const z = Number.isFinite(key.zoom) ? (key.zoom as number) : key.scale;
      return { ...key, scale: z, zoom: z };
    }),
  };
}
/** Create an ephemeral baked render snapshot without changing the saved project. */
export function prepareBoardRenderProject(project: Project): Project {
  if (project.mode !== 'board') return project;
  return {
    ...project,
    bakedBoard: createBakedBoard(project),
    boardView: 'review',
  };
}
