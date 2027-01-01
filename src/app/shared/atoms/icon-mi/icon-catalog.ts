/**
 * Catálogo semántico de íconos → ligadura de Material Icons (variante Outlined).
 * Fuente de verdad: specs/082-estandarizacion-iconos-admin/data-model.md.
 *
 * Las plantillas nunca escriben el nombre de la ligadura de Google directamente
 * (contracts/icon-component-contract.md) — siempre piden un nombre semántico de
 * este catálogo. Los 35 nombres heredados de `app-icon` conservan su vocabulario
 * original para minimizar el cambio en las plantillas que ya los usaban.
 */
export const ICON_CATALOG: Record<string, string> = {
  // Heredados de `app-icon` (mismo nombre semántico, nueva ligadura)
  dashboard: 'dashboard',
  sales: 'point_of_sale',
  reports: 'assessment',
  orders: 'receipt_long',
  tables: 'table_restaurant',
  sessions: 'point_of_sale',
  products: 'shopping_bag',
  categories: 'category',
  promotions: 'local_offer',
  'option-groups': 'tune',
  units: 'straighten',
  inventory: 'inventory_2',
  suppliers: 'local_shipping',
  cash: 'payments',
  'payment-methods': 'credit_card',
  users: 'group',
  eye: 'visibility',
  'eye-off': 'visibility_off',
  settings: 'settings',
  tenants: 'storefront',
  home: 'home',
  receipt: 'receipt',
  cart: 'shopping_cart',
  exit: 'logout',
  search: 'search',
  layers: 'layers',
  transfer: 'sync_alt',
  upload: 'upload',
  close: 'close',
  back: 'arrow_back',
  'check-circle': 'check_circle',
  'alert-circle': 'warning',
  'image-off': 'hide_image',
  copy: 'content_copy',
  download: 'download',

  // Nuevos, derivados de emoji (data-model.md) — el nombre semántico coincide con
  // la ligadura porque no existía vocabulario previo que preservar.
  storefront: 'storefront',
  admin_panel_settings: 'admin_panel_settings',
  shopping_bag: 'shopping_bag',
  group: 'group',
  receipt_long: 'receipt_long',
  payments: 'payments',
  restaurant: 'restaurant',
  table_restaurant: 'table_restaurant',
  palette: 'palette',
  print: 'print',
  check: 'check',
  person: 'person',
  photo_camera: 'photo_camera',
  edit: 'edit',
  circle: 'circle',
  check_circle: 'check_circle',
  location_on: 'location_on',
  call: 'call',
  delivery_dining: 'delivery_dining',
  lock_open: 'lock_open',
  shopping_cart: 'shopping_cart',
  sell: 'sell',
  credit_card: 'credit_card',

  // Descubiertos durante la implementación: SVG artesanales que no pasaban por
  // `app-icon` ni eran emoji (ver data-model.md, sección "descubiertos durante
  // la implementación").
  menu: 'menu',
  notifications: 'notifications',
  expand_more: 'expand_more',
  expand_less: 'expand_less',
  lock: 'lock',
  add: 'add',
  add_circle: 'add_circle',
  schedule: 'schedule',
  qr_code_scanner: 'qr_code_scanner',
  qr_code: 'qr_code',
  delete: 'delete',
  calendar_month: 'calendar_month',
  emoji_events: 'emoji_events',
  autorenew: 'autorenew',
  warning: 'warning',
  arrow_back: 'arrow_back',
  logout: 'logout',
  block: 'block',
  // Activar/desactivar un producto (products-page.component.ts, product-list-card.component.ts):
  // mismo glifo en los dos estados -- rojo al apagar, verde al encender -- para no competir
  // visualmente con el ícono de "Agotado"/"Disponible" (block/check_circle) de al lado.
  power_settings_new: 'power_settings_new',
  category: 'category',
  point_of_sale: 'point_of_sale',

  // spec 120: navegación del calendario del filtro de fecha de Órdenes.
  chevron_left: 'chevron_left',
  chevron_right: 'chevron_right',
  tune: 'tune',
  // spec 152: toggle de filtros colapsables de la Carta del menú en móvil.
  filter_list: 'filter_list',
  sticky_note_2: 'sticky_note_2',

  // spec 106: estrella de proveedor preferido (un solo glifo; el estado
  // "preferido" se distingue por color, no por una segunda ligadura).
  star: 'star',

  // Ícono del encabezado del selector de producto rediseñado del cajero
  // (product-select-pos.component.ts): sin foto de producto, siempre el
  // mismo glifo genérico de heladería.
  icecream: 'icecream',

  // Asa de arrastre de la tabla de tamaños del formulario de producto
  // (product-form.component.ts), rediseño con el lenguaje visual del mockup.
  'drag-handle': 'drag_indicator',

  // spec 137: rediseño de Ajustes (design/ajustes.html) -- íconos nuevos que ese
  // mockup usa y no existían todavía en el catálogo.
  'shield-check': 'verified',
  smartphone: 'smartphone',
  'arrow-left-right': 'swap_horiz',
  'trash-2': 'delete',
  pencil: 'edit',
  plus: 'add',
  store: 'storefront',
  printer: 'print',
  'triangle-alert': 'warning',
  'circle-check': 'check_circle',
  banknote: 'payments',

  // spec 140: control +/- de cantidad en la vista de nueva compra.
  remove: 'remove',

  // spec 159: sección de Auditoría y actividad del panel Super Admin.
  audit: 'history',

  // HU-018: botón "Dividir cuenta" y acciones de unir/asignar del borrador.
  split: 'call_split',
  merge: 'call_merge',

  // Ícono de reserva para un `name` desconocido (contracts/icon-component-contract.md)
  help_outline: 'help_outline',
};

export const ICON_FALLBACK = 'help_outline';
