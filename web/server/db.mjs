// Accept a PostgreSQL pool and expose the query interface used by the site.
export function postgresStore(pool) {
  async function execute(client, statement, values) {
    let parameter = 0;
    const query = statement.replace(/\?/g, () => '$' + ++parameter);
    return client.query(query, values);
  }

  function prepare(statement, values = []) {
    return {
      bind: (...args) => prepare(statement, args),
      async all() {
        const { rows } = await execute(pool, statement, values);
        return { results: rows };
      },
      execute: client => execute(client, statement, values),
    };
  }

  return {
    prepare,
    async batch(statements) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const statement of statements) await statement.execute(client);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
