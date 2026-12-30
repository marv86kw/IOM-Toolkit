"""Generate synthetic reference outputs from a pinned upstream Python implementation.

Run next to oracle.json. See EXTERNAL.md. Standard library only.
"""
import json
import pathlib
import random
import sys

PINS = {
    'lobo': '7de0f2d99b2e470486a6cfe92e27d50db8572b90',
    'simen': '59702b1b79f1a485dc7f5d43e57a1bcb934d7160',
}


def upstream_player(profile, model):
    from core.player import Player
    p = Player()
    x = profile['ext']
    p.asc1_unlocked = profile['asc'] >= 1
    p.asc2_unlocked = profile['asc'] >= 2
    p.arch_level = profile['level']
    p.current_max_floor = profile['record']
    p.total_infernal_cards = x['totalInf']
    p.arch_ability_infernal_bonus = -x['abilityPct'] / 100
    p.starting_speed_pool = profile['speed']
    p.base_stats.update(zip(['Str', 'Agi', 'Per', 'Int', 'Luck', 'Div', 'Corr'], profile['stats']))
    for k, v in profile['up'].items():
        p.set_upgrade_level(int(k), v)
    for k, v in profile['cards'].items():
        p.set_card_level(k, v)
    external = {
        4: x['hestia'], 5: x['axolotl'], 6: x['dino'], 7: x['dino'],
        8: x['chests'] if x['geoduck'] else 0,
        9: x['avada'], 10: x['avada'], 11: x['avada'],
        12: x['bonker'], 13: x['bonker'], 14: x['bonker'],
        15: x['archBundle'], 16: x['ascBundle'], 17: x['ascBundle'],
        18: x['ascBundle'], 19: x['ascBundle'], 20: x['ability'],
        21: x['hades'], 22: x['lynx'], 23: x['kromak'], 24: x['gilded'],
        25: x['quest22'], 26: x['dc14'], 27: x['dc17'],
    }
    if model == 'simen':
        external.update({28: x['obelisk'], 29: x['founder']})
    for row, value in external.items():
        p.set_external_level(row, value)
    if x['infernalMulti']:
        arch = 1 + 0.04 * p.arch_infernal_cards + 0.002 * p.total_infernal_cards
        assert abs(arch * x['infernalMulti'] - p.infernal_multiplier) < 1e-10, 'Provide matching component levels for direct upstream comparison'
    return p


def results(profile, model, seeds):
    from engine.combat_loop import CombatSimulator
    player = upstream_player(profile, model)
    for seed in seeds:
        random.seed(seed)
        dig = CombatSimulator(player.fast_clone()).run_simulation()
        yield [dig.highest_floor, dig.total_time, dig.total_xp, [dig.total_frags[k] for k in range(7)],
               dig.specific_blocks_mined, dig.speed_pool]


if __name__ == '__main__':
    model, directory = sys.argv[1:]
    sys.path.insert(0, str(pathlib.Path(directory).resolve() / 'public'))
    cases = json.loads(pathlib.Path(__file__).with_name('oracle.json').read_text())
    print(json.dumps(dict(pin=PINS[model], runs=[list(results(c['profile'], model, [0, 1, 19])) for c in cases])))
