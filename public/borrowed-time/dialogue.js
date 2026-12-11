/* Borrowed Time: the people in the tower and what they say.
 * Everyone in Evermoor froze at 11:59. Close to Wren's broken watch they get
 * back a breath, enough for a line or two. Nobody explains the echoes; they
 * only notice things.
 *
 * Each person: where they stand (interior tile x, on the row Wren starts on),
 * how they look, and their lines. Talking is always optional.
 */
(function (root) {
  'use strict';

  // looks: skin, hair, coat, trim, hat, extras. h is height in pixels.
  const PEOPLE = {
    hale: { name: 'Master Hale', role: 'the clockmaker', h: 38, skin: '#e7c3a0', hair: '#d8d4cc', coat: '#5a4636', trim: '#c9a14a', hat: 'none', beard: true, glasses: true, apron: '#8a6b4a', pose: 'bench' },
    finch: { name: 'Mr. Finch', role: 'the lamplighter', h: 37, skin: '#d9a985', hair: '#3a2a20', coat: '#3f5a46', trim: '#b9a36a', hat: 'cap', pose: 'pole' },
    ada: { name: 'Ada', role: 'a girl with a snowball', h: 24, skin: '#f0cfae', hair: '#e0b860', coat: '#a84a5a', trim: '#f3e6c8', hat: 'bonnet', pose: 'throw' },
    brindle: { name: 'Mrs. Brindle', role: 'the baker', h: 33, skin: '#c98d6a', hair: '#6b4a3a', coat: '#7a5a8a', trim: '#efe2c4', hat: 'scarf', apron: '#efe2c4', pose: 'basket' },
    odo: { name: 'Watchman Odo', role: 'the night watch', h: 40, skin: '#b57d5a', hair: '#2a1e18', coat: '#2c3a5a', trim: '#c9a14a', hat: 'tall', beard: true, pose: 'lamp' },
    quill: { name: 'Miss Quill', role: 'the librarian', h: 35, skin: '#e9c7a8', hair: '#5a3a5a', coat: '#4a3a5a', trim: '#c9a14a', hat: 'bun', glasses: true, pose: 'book' },
    tomas: { name: 'Tomas', role: 'a student', h: 34, skin: '#8d5a3e', hair: '#1e1612', coat: '#5a4a2a', trim: '#c9b07a', hat: 'none', pose: 'book' },
    lark: { name: 'Lark', role: 'from the choir', h: 27, skin: '#f2d3b6', hair: '#2a1a14', coat: '#efe7da', trim: '#b5303a', hat: 'none', pose: 'sing' },
    bram: { name: 'Bram', role: 'the bell-ringer', h: 39, skin: '#cf9e7c', hair: '#8a8a8a', coat: '#6a3a2a', trim: '#c9a14a', hat: 'none', beard: true, pose: 'rope' },
    penny: { name: 'Mayor Pennyworth', role: 'of Evermoor', h: 38, skin: '#e3b796', hair: '#b8b0a6', coat: '#2a2430', trim: '#d9b25c', hat: 'top', pose: 'speech' },
  };

  // the speaking tubes Master Hale ran through the tower, so his voice can climb when he cannot
  const TUBE = { name: 'Master Hale', role: 'through the speaking tube', look: 'hale' };

  // by level index
  const NPCS = {
    0: [{ who: 'hale', x: 4, lines: [
      'Wren? You can move. Good. My knees certainly cannot.',
      'The great clock needs one more second to reach midnight. Climb up and give it one.',
      'Mind that watch of yours. Broken things keep the strangest time.',
    ] }],
    1: [{ who: 'finch', x: 3, lines: [
      'I was lighting the last lamp on the stair. Still am, it seems.',
      'That girl behind you. Is she with you? She has your walk.',
    ] }],
    2: [{ who: 'ada', x: 7, lines: [
      'I threw a snowball at midnight. It is still up there.',
      'Your friend in the cloak waved at me. Twice. Exactly the same both times.',
    ] }],
    3: [{ tube: true, x: 4, lines: [
      'Can you hear me? I ran these tubes so I could shout at bell-ringers.',
      'The pendulums keep their own time. Ride them. Do not argue with them.',
    ] }],
    4: [{ who: 'brindle', x: 0, lines: [
      'I carried pies up for the midnight crowd. They will keep.',
      'One of your echoes said thank you as she passed. Such manners. Like she had practised.',
    ] }],
    5: [{ who: 'odo', x: 5, lines: [
      'Halt! Who goes... Oh. Only you. Again.',
      'Again? I do not know why I said that.',
    ] }],
    6: [{ tube: true, x: 0, lines: [
      'The library froze harder than the rest of us. Old words are heavy.',
      'Your echoes carry a little time with them. Let them touch what is stuck.',
    ] }],
    7: [{ who: 'quill', x: 0, lines: [
      'Shh. Frozen or not, this is a library.',
      'Someone borrowed every book on clocks. The cards are all signed W.',
    ] }],
    8: [{ who: 'tomas', x: 5, lines: [
      'I was on the last page when it stopped. I may never know how it ends.',
      'Will you? Know how it ends, I mean.',
    ] }],
    9: [{ tube: true, x: 4, lines: [
      'The bells up there answer each other. Every toll turns the room over.',
      'Watch the ring fill. Then trust your feet to the ceiling.',
    ] }],
    10: [{ who: 'lark', x: 11, lines: [
      'We were going to sing at midnight. All of us, in the square.',
      'If you get there first, hum it for me?',
    ] }],
    11: [{ who: 'bram', x: 14, lines: [
      'Rope slipped out of my hands at 11:59. First time in forty years.',
      'There was a girl up there, pale as frost. She asked me the very thing you are about to.',
    ] }],
    12: [{ tube: true, x: 5, lines: [
      'Wren, there is something under you. It is not time. It is what time leaves when it is spent.',
      'Keep climbing. It will take your echoes whatever you do. Do not let it take you.',
    ] }],
    13: [{ who: 'penny', x: 6, lines: [
      'I gave a speech at 11:58. It was too long. I can see that now.',
      'Whatever this is costing you, child, I hope someone pays you back.',
    ] }],
    14: [{ tube: true, x: 4, lines: [
      'One more second, Wren. The hammer needs one more second.',
      'I am sorry I cannot climb with you. I feel as if I have watched you go before.',
    ] }],
  };

  // what the echoes say, floor by floor (the Workshop's echoes are silent)
  const GHOST_LINES = [
    [],
    ['Again.', 'You are doing better than I did.', 'I wave because nobody waved at me.'],
    ['Do not stop on that one.', 'I remember this page.', 'Go on. I will hold it for you.'],
    ['I fell here.', 'Your scarf is longer than mine.', 'Look up. Then look down.'],
    ['It took me here last time.', 'Count us.', 'Give it back, or do not. We will wait.'],
  ];

  // the Hollow Hour never stops to talk; it whispers in passing
  const HOLLOW = {
    start: ['Every borrowed second comes due.', 'Climb, little clock. I am patient.', 'One more second. Everyone says that.'],
    erase: ['That one was late.', 'I keep what you leave behind.', 'The oldest first. That is only fair.', 'She will not mind. She has done this before.'],
    caught: ['Not yet. Go back and try again.', 'You are not spent yet.'],
  };

  root.BTDialogue = { PEOPLE, TUBE, NPCS, GHOST_LINES, HOLLOW };
})(typeof window !== 'undefined' ? window : globalThis);
