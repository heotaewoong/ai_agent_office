import test from 'node:test';
import assert from 'node:assert/strict';
import {createOperationalStore, createPreviewFetcher, projectDashboard} from '../orbit/operational.js';

const fixed = () => new Date('2026-12-05T09:00:00Z');

test('공개 미리보기는 고정 조회 경로에만 예시 데이터를 돌려준다', async () => {
  const fetcher = createPreviewFetcher(fixed);
  const dashboard = await fetcher('/api/dashboard?compact=true&task_results=false');
  assert.equal(dashboard.status, 200);
  const view = projectDashboard(await dashboard.json());
  assert.equal(view.jobs.length, 4);
  assert.ok(view.jobs.every(job => job.title.startsWith('[예시]')), '예시라는 표시가 제목에 있어야 한다');
  assert.equal(view.approvalCount, 2);
  assert.equal(view.blockedCount, 1);
  assert.equal(view.windowClosed, true);
  for (const path of ['/api/assistant/reports', '/api/knowledge?query=x', '/api/channels']) assert.equal((await fetcher(path)).status, 200);
  assert.equal((await fetcher('/api/jobs/anything')).status, 404);
});

test('미리보기 조회기를 쓰는 저장소는 실제 서버 없이 준비 상태가 된다', async () => {
  const store = createOperationalStore(createPreviewFetcher(fixed));
  await store.refresh('dashboard');
  const state = store.get('dashboard');
  assert.equal(state.state, 'ready');
  assert.equal(state.data.jobs[0].id, 'preview-1');
  store.destroy();
});
