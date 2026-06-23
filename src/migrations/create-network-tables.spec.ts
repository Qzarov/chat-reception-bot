import { CreateNetworkTables1760000000001 } from './1760000000001-create-network-tables';

describe('CreateNetworkTables1760000000001', () => {
  const createQueryRunner = () => {
    const queries: string[] = [];
    return {
      queries,
      query: jest.fn(async (sql: string) => {
        queries.push(sql.replace(/\s+/g, ' ').trim());
      }),
    };
  };

  it('creates network tables and unique index', async () => {
    const migration = new CreateNetworkTables1760000000001();
    const queryRunner = createQueryRunner();

    await migration.up(queryRunner as any);

    const joined = queryRunner.queries.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "network_profiles"');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS "coffee_invitations"');
    expect(joined).toContain('idx_network_profiles_telegram_id_unique');
  });

  it('drops created tables and index', async () => {
    const migration = new CreateNetworkTables1760000000001();
    const queryRunner = createQueryRunner();

    await migration.down(queryRunner as any);

    expect(queryRunner.queries).toEqual([
      'DROP INDEX IF EXISTS "idx_network_profiles_telegram_id_unique"',
      'DROP TABLE IF EXISTS "coffee_invitations"',
      'DROP TABLE IF EXISTS "network_profiles"',
    ]);
  });
});
