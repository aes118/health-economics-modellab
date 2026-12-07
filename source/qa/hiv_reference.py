"""Independent numerical reference for the historical HIV teaching case.

Uses Python standard library only. End-of-cycle annual rewards; 20 years;
6% cost discount; no outcome discount; two years of combination benefit/cost.
These values are a replication exercise, not current treatment estimates.
"""
import json


def simulate(combination=False):
    cohort = [1.0, 0.0, 0.0, 0.0]
    total_cost = 0.0
    life_years = 0.0
    trace = [cohort[:]]
    for year in range(1, 21):
        relative_risk = 0.509 if combination and year <= 2 else 1.0
        p_ab, p_ac, p_ad = [x * relative_risk for x in (0.202, 0.067, 0.010)]
        p_bc, p_bd = [x * relative_risk for x in (0.407, 0.012)]
        p_cd = 0.250 * relative_risk
        matrix = [
            [1-p_ab-p_ac-p_ad, p_ab, p_ac, p_ad],
            [0.0, 1-p_bc-p_bd, p_bc, p_bd],
            [0.0, 0.0, 1-p_cd, p_cd],
            [0.0, 0.0, 0.0, 1.0],
        ]
        cohort = [sum(cohort[i] * matrix[i][j] for i in range(4)) for j in range(4)]
        drug = 2278 + (2086 if combination and year <= 2 else 0)
        total_cost += sum(cohort[i] * ([2756, 3052, 9007, 0][i] + (drug if i < 3 else 0)) for i in range(4)) / 1.06 ** year
        life_years += sum(cohort[:3])
        trace.append(cohort[:])
    return {"cost": total_cost, "lifeYears": life_years, "trace": trace}


if __name__ == "__main__":
    print(json.dumps({"mono": simulate(), "combo": simulate(True)}))
