import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {fields,submit} from './drafts.mjs'
import {designs} from './studio/render.js'

const server=new McpServer({name:'neatcv',version:'1.0.0'})
const reply=text=>({content:[{type:'text',text}]})
server.registerTool('list_designs',{description:'List the available NeatCV designs and portrait options.',annotations:{readOnlyHint:true}},
  async()=>reply(designs.map((d,i)=>d+(i<5?' (photo-free)':' (portrait or photo-free portal)')).join('\n')))
server.registerTool('prepare_cv',{
  description:'Create a new draft for staff review. Use only supplied facts, never invent qualifications. Each section has a title and multiline text. Start lines with "# " for a subheading, "@ " for dates and "- " for bullets. Returns a private review code, valid 24 hours. Does not send anything to the customer.',
  inputSchema:{...fields,name:fields.name.trim().min(1)}
},async data=>reply('Open /create → AI import and paste this private code within 24 hours: '+await submit(data)))
await server.connect(new StdioServerTransport())
