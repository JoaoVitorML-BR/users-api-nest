import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddGoogleAuthToUsers20261105000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumns('users', [
      new TableColumn({
        name: 'googleId',
        type: 'varchar',
        length: '255',
        isNullable: true,
        isUnique: true,
      }),
      new TableColumn({
        name: 'authProvider',
        type: 'enum',
        enum: ['local', 'google'],
        default: "'local'",
        isNullable: false,
      }),
    ]);

    await queryRunner.changeColumn(
      'users',
      'password',
      new TableColumn({
        name: 'password',
        type: 'varchar',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.changeColumn(
      'users',
      'password',
      new TableColumn({
        name: 'password',
        type: 'varchar',
        isNullable: false,
      }),
    );

    await queryRunner.dropColumn('users', 'authProvider');
    await queryRunner.dropColumn('users', 'googleId');
  }
}
