export class Cart {
  constructor() {
    this.items = [];
  }

  add(sku, price, qty = 1) {
    if (qty <= 0) throw new Error('qty must be positive');
    const line = this.items.find((i) => i.sku === sku);
    if (line) line.qty += qty;
    else this.items.push({ sku, price, qty });
    return this;
  }

  remove(sku) {
    this.items = this.items.filter((i) => i.sku !== sku);
    return this;
  }

  total() {
    return this.items.reduce((sum, i) => sum + i.price * i.qty, 0);
  }
}
