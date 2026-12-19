import {z} from 'zod'
import {designs} from './studio/render.js'
export const fields={
  design:z.enum(designs),
  name:z.string().max(160),
  role:z.string().max(240),
  contact:z.string().max(600),
  sections:z.array(z.object({title:z.string().max(100),text:z.string().max(12000),columns:z.union([z.literal(1),z.literal(2),z.literal(3)]).optional()})).min(1).max(30)
}
export const documentSchema=z.object({...fields,draftId:z.string().uuid().optional(),
  photo:z.string().max(1500000).regex(/^(?:data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*)?$/),
  portal:z.boolean(),compactMode:z.enum(['auto','manual','off']).default('manual'),pageLimit:z.union([z.literal(0),z.literal(1),z.literal(2)]).default(1),spacing:z.number().min(2).max(10),size:z.number().min(9).max(14)
})
