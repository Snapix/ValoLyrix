import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareBoardRenderProject } from '../boardBake';
import type { Project } from '../../types/project';

test('Board preview/export use an ephemeral baked snapshot without mutating the source project', () => {
  const project = {
    mode: 'board',
    board: { width: 1080, height: 1920, scenes: [], cameraKeyframes: [], wordStates: {}, defaultPlacement: 'center' },
    boardView: 'edit',
    bakedBoard: null,
    tracks: [],
    duration: 6,
  } as unknown as Project;
  const renderProject = prepareBoardRenderProject(project);
  assert.equal(renderProject.boardView, 'review');
  assert.ok(renderProject.bakedBoard);
  assert.equal(project.boardView, 'edit');
  assert.equal(project.bakedBoard, null);
});

test('Classic projects are returned unchanged', () => {
  const project = { mode: 'classic' } as Project;
  assert.equal(prepareBoardRenderProject(project), project);
});
