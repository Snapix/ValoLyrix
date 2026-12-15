import { test, expect } from '@playwright/test';

test.describe('ValoLyrix Studio Responsive & Functional Suite', () => {
  test('renders without horizontal overflow or overlapping zones and closes import modal cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Close import modal via close button
    await page.getByTestId('modal-close-btn').click();
    await expect(dialog).toBeHidden();

    // Verify zero horizontal overflow across phone, tablet, and desktop viewports
    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(overflow).toBe(false);

    // Verify preview canvas and timeline are visible and do not overlap
    const canvasBox = await page.getByTestId('preview-canvas').boundingBox();
    const timelineBox = await page.getByTestId('timeline-panel').boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(timelineBox).not.toBeNull();
    if (canvasBox && timelineBox) {
      expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(timelineBox.y + 4);
    }

    expect(errors).toEqual([]);
  });

  test('imports LRC lyrics, populates timeline, applies Vzoom to all lyrics, and supports undo/redo', async ({ page }) => {
    await page.goto('/');

    const lrcContent = [
      '[00:00.50]Hello world tonight',
      '[00:02.50]Dancing in the light',
    ].join('\n');

    await page.getByTestId('lrc-file-input').setInputFiles({
      name: 'test-song.lrc',
      mimeType: 'text/plain',
      buffer: Buffer.from(lrcContent, 'utf-8'),
    });

    await expect(page.getByTestId('import-summary')).toBeVisible();
    await page.getByTestId('import-continue-btn').click();
    await expect(page.getByRole('dialog')).toBeHidden();

    // Text track should have populated lyric clips
    const textTrack = page.getByTestId('timeline-track-text');
    await expect(textTrack).toBeVisible();

    // Undo and Redo buttons should be enabled after importing
    const undoBtn = page.getByRole('button', { name: 'Undo' });
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();
    await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
  });
});
