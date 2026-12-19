import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IRefreshToken {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  isSuperAdmin: boolean;
  /** SHA-256 hash of the opaque refresh token (raw token is never stored). */
  tokenHash: string;
  tokenVersion: number;
  rememberMe: boolean;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedByHash?: string;
  userAgent?: string;
  ip?: string;
  createdAt: Date;
  updatedAt: Date;
}

const RefreshTokenSchema = new Schema<IRefreshToken>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    isSuperAdmin: { type: Boolean, default: false },
    tokenHash: { type: String, required: true, unique: true },
    tokenVersion: { type: Number, required: true, default: 1 },
    rememberMe: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    ip: { type: String, default: "" },
  },
  { timestamps: true }
);

// MongoDB TTL index automatically purges expired refresh token records.
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function getRefreshTokenModel(conn: Connection): Model<IRefreshToken> {
  return (
    (conn.models.RefreshToken as Model<IRefreshToken>) ||
    conn.model<IRefreshToken>("RefreshToken", RefreshTokenSchema)
  );
}
