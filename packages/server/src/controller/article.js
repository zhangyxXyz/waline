const BaseRest = require('./rest.js');
const { isLoopback } = require('../service/loopback.js');

module.exports = class extends BaseRest {
  async getAction() {
    this.ctx.set('Cache-Control', 'no-store');
    if (this.get('site') === '1') {
      const rows = await this.getModel('Counter').select({}, { field: ['time'] });
      return this.success({
        pageViews: rows.reduce((total, row) => total + (Number(row.time) || 0), 0),
      });
    }

    return this.runCore((core, ctx) => core.counter.get(this.get(), ctx), { json: true });
  }

  postAction() {
    if (
      (this.post('type') || 'time') === 'time' &&
      (isLoopback(this.ctx.get('Origin')) || isLoopback(this.ctx.get('Referer')))
    ) {
      return this.ctx.throw(403);
    }
    const counter = this.getModel('Counter');

    // ThinkJS interrupts the controller when sending success. Finish the transaction first.
    return this.runCore((core, ctx) => core.counter.update(this.post(), ctx), {
      json: true,
      withModels: (run) =>
        counter.withCounterTransaction
          ? counter.withCounterTransaction((scoped) => run({ counter: scoped }))
          : run({ counter }),
    });
  }
};
