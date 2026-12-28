# Tab order, page setup, dash clean-up, save.
order = ['Summary', 'Dashboard', 'Demand', 'Demand charts', 'Past pick-up', 'Pick-up', 'Pick-up charts', 'Sales charts', 'Weekly trend', 'Monthly',
         'Best & worst', 'Geography', 'Properties', 'Source markets', 'Clients & channels', 'Lead time & LOS', 'Meal plan & mix',
         'Cancellation heatmap', 'Cancellation charts', 'Cancellations', 'Rebooking charts', 'Rebooking', 'Rebooking cases',
         'Multi-room charts', 'Multi-room', 'Allotment & offer charts', 'Allotment', 'Allotment properties', 'Allotment calendar',
         'Offers', 'Offer detail', 'Rate plans', 'Notes']
assert set(wb.sheetnames) <= set(order), set(wb.sheetnames) - set(order)
wb._sheets = [wb[n] for n in order if n in wb.sheetnames]
wb.active = 0
for ws in wb.worksheets:
    ws.page_setup.orientation = 'landscape'
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_view.tabSelected = ws.title == 'Summary'
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and ('–' in c.value or '—' in c.value):
                c.value = c.value.replace(' – ', ', ').replace(' — ', ', ').replace('–', '-').replace('—', '-')
for n in ['Summary', 'Dashboard']:
    wb[n].sheet_properties.tabColor = NAVY
for n in ['Demand charts', 'Past pick-up', 'Pick-up charts', 'Sales charts', 'Cancellation heatmap', 'Cancellation charts', 'Rebooking charts',
          'Multi-room charts', 'Allotment & offer charts']:
    if n in wb.sheetnames:
        wb[n].sheet_properties.tabColor = 'E08A2E'
r = 4
for ch in wb['Past pick-up']._charts:
    ch.anchor = f'I{r}'
    ch.width = 28
    r += int(ch.height * 2) + 3
buf = io.BytesIO()
wb.save(buf)
RESULT = buf.getvalue()
