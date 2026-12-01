-- Pandoc filter: tables as the lab manual sets them (a centred, small booktabs tabular in a
-- table float placed here), instead of pandoc's default longtable.

local function cell_latex(cell)
  local doc = pandoc.Pandoc(cell.contents)
  local s = pandoc.write(doc, 'latex'):gsub('\n+$', ''):gsub('\n', ' ')
  return s
end

local function row_latex(row)
  local cells = {}
  for _, c in ipairs(row.cells) do cells[#cells + 1] = cell_latex(c) end
  return table.concat(cells, ' & ') .. ' \\\\'
end

function Table(t)
  local ncol = #t.colspecs
  local align = {}
  for i = 1, ncol do align[i] = 'l' end
  local lines = {
    '\\begin{table}[H]', '\\centering', '\\small',
    '\\begin{tabular}{' .. table.concat(align, ' ') .. '}', '\\toprule',
  }
  for _, r in ipairs(t.head.rows) do
    local cells = {}
    for _, c in ipairs(r.cells) do cells[#cells + 1] = '\\textbf{' .. cell_latex(c) .. '}' end
    lines[#lines + 1] = table.concat(cells, ' & ') .. ' \\\\'
  end
  lines[#lines + 1] = '\\midrule'
  for _, body in ipairs(t.bodies) do
    for _, r in ipairs(body.body) do lines[#lines + 1] = row_latex(r) end
  end
  lines[#lines + 1] = '\\bottomrule'
  lines[#lines + 1] = '\\end{tabular}'
  local cap = pandoc.utils.stringify(t.caption.long or {})
  if cap ~= '' then lines[#lines + 1] = '\\caption{' .. cap .. '}' end
  lines[#lines + 1] = '\\end{table}'
  return pandoc.RawBlock('latex', table.concat(lines, '\n'))
end
