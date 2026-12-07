"""Independent Decimal calculation from the supplied migraine slide.

The tree engine is not imported. Rows retain full conditional probabilities,
rather than multiplying the rounded joint probabilities printed in the slide.
"""
from decimal import Decimal as D
import json

out = {}
for identifier, relief, no_recurrence, costs, letters in [
    ('sumatriptan', '.558', '.594', ['16.10', '32.20', '16.10', '79.26', '1172.00'], 'ABCDE'),
    ('caffeine_ergotamine', '.379', '.703', ['1.32', '2.64', '1.32', '64.45', '1157.00'], 'FGHIJ'),
]:
    relief, no_recurrence = D(relief), D(no_recurrence)
    probabilities = [
        relief * no_recurrence,
        relief * (1 - no_recurrence),
        (1 - relief) * D('.92'),
        (1 - relief) * D('.08') * D('.998'),
        (1 - relief) * D('.08') * D('.002'),
    ]
    utilities = list(map(D, ['1', '.9', '-.3', '.1', '-.3']))
    costs = list(map(D, costs))
    paths = [{
        'pathway': letter, 'probability': str(probability), 'cost': str(cost),
        'effect': str(utility), 'expectedCost': str(probability * cost),
        'expectedEffect': str(probability * utility),
    } for letter, probability, cost, utility in zip(letters, probabilities, costs, utilities)]
    out[identifier] = {
        'cost': str(sum(p * c for p, c in zip(probabilities, costs))),
        'effect': str(sum(p * u for p, u in zip(probabilities, utilities))),
        'probability': str(sum(probabilities)), 'paths': paths,
    }

delta_cost = D(out['sumatriptan']['cost']) - D(out['caffeine_ergotamine']['cost'])
delta_effect = D(out['sumatriptan']['effect']) - D(out['caffeine_ergotamine']['effect'])
out['incremental'] = {'cost': str(delta_cost), 'effect': str(delta_effect), 'icer': str(delta_cost / delta_effect)}
print(json.dumps(out, indent=2))
