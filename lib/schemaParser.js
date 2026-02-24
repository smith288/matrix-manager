/**
 * Parse .star files for config parameters and schema definitions.
 * Extracts config keys from config.get(), config.str(), config.bool()
 * and optionally from get_schema() with schema.Dropdown, schema.Text, etc.
 */

/**
 * Parse config.get("KEY", "default"), config.str("KEY", "default"), config.bool("KEY", default)
 */
function parseConfigCalls(content) {
  const fields = [];
  const seen = new Set();

  // config.get("key", "default") or config.get("key")
  const getRe = /config\.get\s*\(\s*["']([^"']+)["']\s*(?:,\s*(.+?))?\s*\)/g;
  let m;
  while ((m = getRe.exec(content)) !== null) {
    const key = m[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const defaultVal = m[2] ? parseDefault(m[2]) : '';
    fields.push({
      id: key,
      name: keyToTitle(key),
      desc: '',
      type: 'string',
      default: defaultVal,
    });
  }

  // config.str("key", "default") or config.str("key")
  const strRe = /config\.str\s*\(\s*["']([^"']+)["']\s*(?:,\s*(.+?))?\s*\)/g;
  while ((m = strRe.exec(content)) !== null) {
    const key = m[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const defaultVal = m[2] ? parseDefault(m[2]) : '';
    fields.push({
      id: key,
      name: keyToTitle(key),
      desc: '',
      type: 'string',
      default: defaultVal,
    });
  }

  // config.bool("key", default) or config.bool("key")
  const boolRe = /config\.bool\s*\(\s*["']([^"']+)["']\s*(?:,\s*(True|False|true|false))?\s*\)/g;
  while ((m = boolRe.exec(content)) !== null) {
    const key = m[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const defaultVal = m[2] ? (m[2].toLowerCase() === 'true') : false;
    fields.push({
      id: key,
      name: keyToTitle(key),
      desc: '',
      type: 'boolean',
      default: defaultVal,
    });
  }

  return fields;
}

function parseDefault(s) {
  s = s.trim();
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\"/g, '"');
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/\\'/g, "'");
  if (s === 'True' || s === 'true') return true;
  if (s === 'False' || s === 'false') return false;
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d*\.\d+$/.test(s)) return parseFloat(s);
  return s;
}

function keyToTitle(key) {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .trim()
    .replace(/^\w/, c => c.toUpperCase());
}

/**
 * Extract key=value pairs from a schema block like schema.Dropdown(id="x", name="y", ...)
 */
function parseSchemaBlock(block) {
  const obj = {};
  const pairRe = /(\w+)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|True|False|[a-zA-Z_][a-zA-Z0-9_.\[\]]*)/g;
  let m;
  while ((m = pairRe.exec(block)) !== null) {
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    obj[m[1]] = v;
  }
  return obj;
}

/**
 * Parse get_schema() and schema.* field definitions
 */
function parseSchema(content) {
  const fields = [];

  if (!content.includes('get_schema') || !content.includes('schema.Schema')) {
    return null;
  }

  // Find options variables (e.g. teamOptions = [...], rotationOptions = [...])
  const optionVars = {};
  const optionsAssignRe = /([a-zA-Z_][a-zA-Z0-9_]*Options?)\s*=\s*\[/g;
  let om;
  while ((om = optionsAssignRe.exec(content)) !== null) {
    const varName = om[1];
    const start = om.index + om[0].length;
    let depth = 1;
    let i = start;
    while (i < content.length && depth > 0) {
      if (content[i] === '[') depth++;
      else if (content[i] === ']') depth--;
      i++;
    }
    const block = content.slice(start, i - 1);
    const opts = [];
    const optRe = /schema\.Option\s*\([\s\S]*?display\s*=\s*["']([^"']*)["'][\s\S]*?value\s*=\s*["']([^"']*)["'][\s\S]*?\)/g;
    let optm;
    while ((optm = optRe.exec(block)) !== null) {
      opts.push({ display: optm[1], value: optm[2] });
    }
    if (opts.length > 0) optionVars[varName] = opts;
  }

  // schema.Location( ... )
  const locationBlocks = content.match(/schema\.Location\s*\(([\s\S]*?)\)\s*(?:,|\])/g);
  if (locationBlocks) {
    for (const blk of locationBlocks) {
      const p = parseSchemaBlock(blk);
      if (p.id) {
        fields.push({
          id: p.id,
          name: p.name || p.id,
          desc: p.desc || '',
          type: 'location',
          default: '',
        });
      }
    }
  }

  // schema.Dropdown( ... )
  const dropdownBlocks = content.match(/schema\.Dropdown\s*\(([\s\S]*?)\)\s*(?:,|\])/g);
  if (dropdownBlocks) {
    for (const blk of dropdownBlocks) {
      const p = parseSchemaBlock(blk);
      if (p.id) {
        const optionsVar = p.options;
        const options = optionsVar ? (optionVars[optionsVar] || []) : [];
        let defaultVal = '';
        if (p.default) {
          const dm = p.default.match(/(\w+)\[(\d+)\]\.value/);
          if (dm && optionVars[dm[1]] && optionVars[dm[1]][parseInt(dm[2], 10)]) {
            defaultVal = optionVars[dm[1]][parseInt(dm[2], 10)].value;
          } else if (p.default.startsWith('"') || p.default.startsWith("'")) {
            defaultVal = p.default.slice(1, -1);
          }
        }
        if (!defaultVal && options.length > 0) defaultVal = options[0].value;
        fields.push({
          id: p.id,
          name: p.name || p.id,
          desc: p.desc || '',
          type: 'dropdown',
          default: defaultVal,
          options,
        });
      }
    }
  }

  // schema.Text( ... )
  const textBlocks = content.match(/schema\.Text\s*\(([\s\S]*?)\)\s*(?:,|\])/g);
  if (textBlocks) {
    for (const blk of textBlocks) {
      const p = parseSchemaBlock(blk);
      if (p.id) {
        fields.push({
          id: p.id,
          name: p.name || p.id,
          desc: p.desc || '',
          type: 'string',
          default: (p.default && (p.default.startsWith('"') || p.default.startsWith("'"))) ? p.default.slice(1, -1) : (p.default || ''),
        });
      }
    }
  }

  // schema.Toggle( ... )
  const toggleBlocks = content.match(/schema\.Toggle\s*\(([\s\S]*?)\)\s*(?:,|\])/g);
  if (toggleBlocks) {
    for (const blk of toggleBlocks) {
      const p = parseSchemaBlock(blk);
      if (p.id) {
        fields.push({
          id: p.id,
          name: p.name || p.id,
          desc: p.desc || '',
          type: 'boolean',
          default: p.default === 'True' || p.default === 'true',
        });
      }
    }
  }

  return fields.length > 0 ? fields : null;
}

/**
 * Merge config-call fields with schema fields. Schema takes precedence for
 * name/desc/type/options; config calls fill in any keys not in schema.
 */
function mergeFields(configFields, schemaFields) {
  const byId = new Map();
  for (const f of configFields) {
    byId.set(f.id, { ...f });
  }
  if (schemaFields) {
    for (const f of schemaFields) {
      const existing = byId.get(f.id);
      if (existing) {
        Object.assign(existing, f);
      } else {
        byId.set(f.id, { ...f });
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Parse star file content and return config schema for the app.
 */
function parseConfigSchema(content) {
  const configFields = parseConfigCalls(content);
  const schemaFields = parseSchema(content);
  const fields = mergeFields(configFields, schemaFields);

  return {
    fields: fields.sort((a, b) => a.id.localeCompare(b.id)),
    hasSchema: !!schemaFields,
  };
}

/**
 * Parse config string "key1=value1 key2=value2" into object.
 */
function parseConfigString(configStr) {
  const obj = {};
  if (!configStr || !configStr.trim()) return obj;
  const parts = configStr.trim().split(/\s+/);
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq > 0) {
      let key = part.slice(0, eq);
      let val = part.slice(eq + 1);
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1).replace(/\\"/g, '"');
      if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1).replace(/\\'/g, "'");
      obj[key] = val;
    }
  }
  return obj;
}

/**
 * Serialize config object to "key1=value1 key2=value2" string.
 */
function serializeConfig(obj) {
  return Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => {
      const str = String(v);
      if (str.includes(' ') || str.includes('=') || str.includes('"') || str.includes("'")) {
        return `${k}="${str.replace(/"/g, '\\"')}"`;
      }
      return `${k}=${str}`;
    })
    .join(' ');
}

module.exports = {
  parseConfigSchema,
  parseConfigString,
  serializeConfig,
};
