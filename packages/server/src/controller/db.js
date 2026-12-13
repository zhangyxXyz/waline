const BaseRest = require('./rest.js');

module.exports = class DBController extends BaseRest {
  getAction() {
    this.ctx.set('Cache-Control', 'private, no-store');
    return this.runCore((core, ctx) => core.database.export({}, ctx));
  }

  postAction() {
    const { table } = this.get();
    const data = this.post();
    if (
      String(table).toLowerCase() === 'comment' &&
      (data.visibility === 'private' || data.private_user_a || data.private_user_b)
    ) {
      return this.fail(400, 'Private comments require an offline, identity-preserving restore');
    }
    const storage = this.config('storage');

    if (storage === 'leancloud' || storage === 'mysql') {
      for (const field of ['insertedAt', 'createdAt', 'updatedAt']) {
        if (data[field]) data[field] = new Date(data[field]);
      }
    }
    if (storage === 'mysql') {
      for (const field of ['insertedAt', 'createdAt', 'updatedAt']) {
        if (data[field]) data[field] = think.datetime(data[field], 'YYYY-MM-DD HH:mm:ss');
      }
    }

    return this.runCore((core, ctx) => core.database.import({ table, data }, ctx));
  }

  putAction() {
    const { table, objectId } = this.get();

    const data = this.post();
    if (
      String(table).toLowerCase() === 'comment' &&
      [
        'visibility',
        'visibility_source',
        'private_user_a',
        'private_user_b',
        'user_id',
        'pid',
        'rid',
        'url',
      ].some((key) => key in data)
    ) {
      return this.fail(400, 'Comment audience and ownership are immutable');
    }

    return this.runCore(async (core, ctx) => {
      await core.database.update({ table, objectId, data }, ctx);
    });
  }

  deleteAction() {
    return this.runCore(async (core, ctx) => {
      await core.database.clear({ table: this.get('table') }, ctx);
    });
  }
};
