import { Schema, type Connection, type Model, type Types } from "mongoose";

export interface IHelpdeskCategory {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const HelpdeskCategorySchema = new Schema<IHelpdeskCategory>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

HelpdeskCategorySchema.index({ tenantId: 1, name: 1 }, { unique: true });

export function getHelpdeskCategoryModel(conn: Connection): Model<IHelpdeskCategory> {
  return (
    (conn.models.HelpdeskCategory as Model<IHelpdeskCategory>) ||
    conn.model<IHelpdeskCategory>("HelpdeskCategory", HelpdeskCategorySchema)
  );
}
