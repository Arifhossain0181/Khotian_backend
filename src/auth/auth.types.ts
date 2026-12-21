export type AccessTokenPayload = {
  sub: string;
  email: string;
  role: 'USER' | 'ADMIN';
  type: 'access';
};

export type RefreshTokenPayload = {
  sub: string;
  sid: string;
  type: 'refresh';
};

export type AuthenticatedUser = {
  id: string;
  email: string;
  role: 'USER' | 'ADMIN';
  name: string;
};
