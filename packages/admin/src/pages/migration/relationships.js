import request from '../../utils/request.js';

const RELATIONSHIPS = [
  ['pid', 'Comment'],
  ['rid', 'Comment'],
  ['user_id', 'Users'],
];

const getMappedId = (map, id) => (id && map && Object.hasOwn(map, id) ? map[id] : undefined);

// The fork's DB endpoint rejects private inserts and changes to ownership or thread IDs.
// Check the whole file before the importer clears any tables.
export const requiresOfflineRestore = (comments) =>
  comments.some(
    (row) =>
      row.visibility === 'private' ||
      row.private_user_a ||
      row.private_user_b ||
      RELATIONSHIPS.some(([field]) => row[field] && row[field] !== '0'),
  );

export const restoreCommentRelationships = async (comments, idMaps, onProgress) => {
  const updates = [];

  for (const comment of comments) {
    const objectId = getMappedId(idMaps.Comment, comment.objectId);
    if (!objectId) continue;

    const body = {};
    for (const [field, table] of RELATIONSHIPS) {
      const mappedId = getMappedId(idMaps[table], comment[field]);
      // The initial insert omitted these fields, even if an ID did not change.
      if (mappedId) body[field] = mappedId;
    }

    if (Object.keys(body).length > 0) updates.push({ objectId, body });
  }

  let completed = 0;
  for (const { objectId, body } of updates) {
    // oxlint-disable-next-line no-await-in-loop
    await request({ url: `db?table=Comment&objectId=${objectId}`, method: 'PUT', body });
    completed += 1;
    onProgress(completed, updates.length);
  }
};
