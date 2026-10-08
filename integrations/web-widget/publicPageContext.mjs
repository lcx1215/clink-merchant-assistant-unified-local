export function publicWidgetPageContext(config = {}) {
  if (typeof config.getPublicPageContext !== 'function') return {};
  let context;
  try {
    context = config.getPublicPageContext();
  } catch {
    return {};
  }
  if (!context || typeof context !== 'object' || Array.isArray(context)) return {};

  const title = publicText(context.title, 120);
  const productArea = publicText(context.product_area, 80);
  return {
    ...(title ? { title } : {}),
    ...(productArea ? { product_area: productArea } : {})
  };
}

function publicText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}
