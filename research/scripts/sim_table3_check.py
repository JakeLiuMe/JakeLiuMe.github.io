"""Re-derive the summary statistics the paper reports for its Table 3 from the transcribed rows."""
import csv, math, statistics as st
rows = [r for r in csv.DictReader(l for l in open('research/data/sim-table3.csv') if not l.startswith('#'))]
d = [float(r['sim']) - float(r['no_sim']) for r in rows]
m, s = st.mean(d), st.stdev(d); se = s / math.sqrt(len(d)); t = m / se
T975_DF9 = 2.2621571627
print('means', [round(st.mean(float(r[k]) for r in rows), 2) for k in ('start', 'no_sim', 'sim')])
print('mean diff %.3f  sd %.3f  t(9) = %.2f  95%% CI [%.2f, %.2f]  SIM higher in %d of 10' % (m, s, t, m - T975_DF9 * se, m + T975_DF9 * se, sum(x > 0 for x in d)))
