import {test, expect} from '@playwright/test';

for (const compiler of ['rust', 'selfhost']) test(`${compiler}: compiler-bundled modules compile and run without checkout paths`, async ({page, context}) => {
  const libraries = [];
  context.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/selfhost/libraries.json')) libraries.push(request);
  });
  await page.goto(`./?compiler=${compiler}`);
  await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
  expect(libraries).toHaveLength(0);
  const source = `(module
    (@use "walz:parser/number" (func $number.i32))
    (func $main (export "main") (result i32)
      (@match (call $number.i32 (@string.bytes "42"))
        (@case none () -1) (@case some ($n) $n))))`;
  for (let i = 0; i < 2; i++) {
    await page.getByLabel('Walz source').fill(source);
    await page.getByRole('button', {name: 'Compile', exact: true}).click();
    await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
    await page.getByRole('button', {name: 'Run', exact: true}).click();
    await expect(page.getByTestId('run-output')).toHaveText('42');
  }
  expect(libraries).toHaveLength(compiler === 'selfhost' ? 1 : 0);
});

test('Rust: bundled SIMD runs in the browser compiler', async ({page}) => {
  await page.goto('./?compiler=rust');
  await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
  await page.getByLabel('Walz source').fill(`(module
    (@use "walz:simd/bitmap" (func $bitmap.full) (func $bitmap.count))
    (func $main (export "main") (result i32) (call $bitmap.count (call $bitmap.full 42))))`);
  await page.getByRole('button', {name: 'Compile', exact: true}).click();
  await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
  await page.getByRole('button', {name: 'Run', exact: true}).click();
  await expect(page.getByTestId('run-output')).toHaveText('42');
});

test('Rust: malformed bundled selections report errors and the worker recovers', async ({page}) => {
  await page.goto('./?compiler=rust');
  await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
  for (const selection of ['()', '"bad"', '(func)', '(func $missing)']) {
    await page.getByLabel('Walz source').fill(`(module (@use "walz:simd/bitmap" ${selection}))`);
    await page.getByRole('button', {name: 'Compile', exact: true}).click();
    await expect(page.getByTestId('compile-status')).toContainText('Compilation error');
    await expect(page.getByTestId('diagnostics')).toContainText('E_CORE_MEMBER');
    await expect(page.getByRole('button', {name: 'Run', exact: true})).toBeDisabled();
  }
  await page.getByLabel('Walz source').fill(`(module
    (@use "walz:simd/bitmap" (func $bitmap.full) (func $bitmap.count))
    (func $main (export "main") (result i32) (call $bitmap.count (call $bitmap.full 42))))`);
  await page.getByRole('button', {name: 'Compile', exact: true}).click();
  await expect(page.getByTestId('compile-status')).toContainText('Compiled successfully');
  await page.getByRole('button', {name: 'Run', exact: true}).click();
  await expect(page.getByTestId('run-output')).toHaveText('42');
});
