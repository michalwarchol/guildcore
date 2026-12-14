import {
  EVERYONE_PERMISSIONS,
  Permission,
  canAssignTier,
  canManageMembers,
  hasPermission,
  memberTier,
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

describe('memberTier', () => {
  it.each([
    [0, 'member'],
    [EVERYONE_PERMISSIONS, 'member'],
    [Permission.MANAGE_CHANNELS | EVERYONE_PERMISSIONS, 'member'],
    [Permission.MANAGE_GUILD, 'moderator'],
    [Permission.MANAGE_GUILD | EVERYONE_PERMISSIONS, 'moderator'],
    [Permission.ADMINISTRATOR, 'administrator'],
    [Permission.ADMINISTRATOR | Permission.MANAGE_GUILD, 'administrator'],
    [Permission.ADMINISTRATOR | EVERYONE_PERMISSIONS, 'administrator'],
  ] as const)('maps %i to %s', (granted, tier) => {
    expect(memberTier(granted)).toBe(tier);
  });
});

describe('canAssignTier', () => {
  it.each([
    ['administrator', 'member', 'moderator', true],
    ['administrator', 'member', 'administrator', true],
    ['administrator', 'moderator', 'administrator', true],
    ['administrator', 'moderator', 'member', true],
    ['administrator', 'administrator', 'moderator', true],
    ['administrator', 'administrator', 'member', true],
    ['moderator', 'member', 'moderator', true],
    ['moderator', 'moderator', 'member', true],
    ['moderator', 'member', 'administrator', false],
    ['moderator', 'moderator', 'administrator', false],
    ['moderator', 'administrator', 'member', false],
    ['moderator', 'administrator', 'moderator', false],
    ['member', 'member', 'moderator', false],
    ['member', 'moderator', 'member', false],
  ] as const)('%s moving %s to %s: %s', (actor, current, next, allowed) => {
    expect(canAssignTier(actor, current, next)).toBe(allowed);
  });
});
