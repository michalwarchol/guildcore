import {
  EVERYONE_PERMISSIONS,
  Permission,
  canManageMembers,
  hasPermission,
} from './permissions';

describe('hasPermission', () => {
  it('lets an administrator pass every check', () => {
    for (const flag of Object.values(Permission)) {
      expect(hasPermission(Permission.ADMINISTRATOR, flag)).toBe(true);
    }
  });

  it('denies a flag the member does not have', () => {
    expect(
      hasPermission(EVERYONE_PERMISSIONS, Permission.MANAGE_CHANNELS),
    ).toBe(false);
    expect(hasPermission(EVERYONE_PERMISSIONS, Permission.VIEW_CHANNEL)).toBe(
      true,
    );
  });

  it('does not treat an OR mask as either permission', () => {
    expect(
      hasPermission(
        Permission.MANAGE_GUILD,
        Permission.ADMINISTRATOR | Permission.MANAGE_GUILD,
      ),
    ).toBe(false);
  });
});

describe('canManageMembers', () => {
  it('allows an administrator or a guild manager', () => {
    expect(canManageMembers(Permission.ADMINISTRATOR)).toBe(true);
    expect(canManageMembers(Permission.MANAGE_GUILD)).toBe(true);
    expect(canManageMembers(EVERYONE_PERMISSIONS)).toBe(false);
  });
});
