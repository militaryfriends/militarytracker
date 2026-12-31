import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { unfinishedProject } from '../resumeStart';
import type { BodyProject } from '../../types';

const P = { id: 'x', analysisId: 'a1', status: 'active', strategy: 'cut_fast' } as unknown as BodyProject;

test('준비하다 멈춘 프로젝트만 잇는다', () => {
  assert.equal(unfinishedProject(P, 'a1'), P);
  assert.equal(unfinishedProject(null, 'a1'), null);
  assert.equal(unfinishedProject(P, 'a2'), null);
  assert.equal(unfinishedProject({ ...P, status: 'abandoned' } as BodyProject, 'a1'), null);
  assert.equal(unfinishedProject({ ...P, strategy: undefined } as BodyProject, 'a1'), null);
});

test('앱을 다시 켜면 멈춘 자리로 가고, 프로젝트를 또 만들지 않는다', () => {
  const layout = fs.readFileSync('app/_layout.tsx', 'utf8');
  assert.match(layout, /half \? '\/project\/start\?resume=1' : fresh \? '\/project' : '\/onboard'/);
  const start = fs.readFileSync('app/project/start.tsx', 'utf8');
  assert.match(start, /kept \? Promise\.resolve\(kept\) : startProject\(/);
  assert.match(fs.readFileSync('app/project/index.tsx', 'utf8'), /signingUp \? '\/project\/start\?resume=1' : '\/project\/checkin'/);
});
