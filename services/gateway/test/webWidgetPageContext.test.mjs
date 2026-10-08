import test from 'node:test';
import assert from 'node:assert/strict';
import { publicWidgetPageContext } from '../../../integrations/web-widget/publicPageContext.mjs';

test('web widget does not collect browser page metadata by default', () => {
  assert.deepEqual(publicWidgetPageContext({}), {});
});

test('web widget accepts only explicit bounded public page fields', () => {
  let called = false;
  const context = publicWidgetPageContext({
    getPublicPageContext() {
      called = true;
      return {
        title: `  ${'T'.repeat(150)}  `,
        product_area: ' Billing ',
        url: '/accounts/customer-private-id',
        entity_id: 'customer-private-id',
        visible_text: 'private page content'
      };
    }
  });

  assert.equal(called, true);
  assert.equal(context.title.length, 120);
  assert.equal(context.product_area, 'Billing');
  assert.equal('url' in context, false);
  assert.equal('entity_id' in context, false);
  assert.equal('visible_text' in context, false);
});
