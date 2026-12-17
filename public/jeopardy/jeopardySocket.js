//all jeopardy-specific backend logic

module.exports = (io) => {

    let numPlayers = 0
    const players = {} //socket.id: player name
    const teams = {} //team name: {points: number, players: [array of player names]}
    // const buzzerQueue = [] //array of player names
    const hosts = [] //ids of hosts
    const cluesPlayed = [] //array of clue indexes
    const teamsBuzzed = [] //names of teams that already buzzed on current clue
    let gameFile = 'sample_game.json' //current game .json in /games

    io.on('connection', (socket) => {
        //when display, host, or player page opened
        socket.on('joinGame', (type, prevName, prevTeam) => {
            //add player (prevName/prevTeam sent if player is reconnecting)
            if (type === 'player') {
                numPlayers++

                //next available player name
                let name = 'Player ' + numPlayers
                for (let i = numPlayers+1; Object.values(players).includes(name); i++)
                    name = 'Player ' + i
                //keep previous name if still free
                if (prevName && !Object.values(players).includes(prevName))
                    name = prevName
                players[socket.id] = name

                //back onto previous team if it still exists
                if (prevTeam && Object.hasOwn(teams, prevTeam)) {
                    teams[prevTeam].players.push(name)
                    io.emit('setTeams', teams)
                }

                socket.emit('setName', name)
                socket.emit('setTeams', teams)
                io.emit('setPlayers', Object.values(players))
            }
            //add host
            if (type === 'host') {
                hosts.push(socket.id)
                socket.emit('setGame', gameFile, require('fs').readdirSync(__dirname + '/games').filter(file => file.endsWith('.json')))
            }
            //add display
            if (type === 'display') {
                socket.emit('setGame', gameFile)
            }
        })

        //when host or display has loaded the game and is ready for teams/clues
        socket.on('gameLoaded', () => {
            socket.emit('setTeams', teams)
            socket.emit('setPlayers', Object.values(players))
            socket.emit('setClues', cluesPlayed)
        })

        //when player changes name
        socket.on('changeName', (name) => {
            //duplicate name
            prevName = players[socket.id]
            if (Object.values(players).includes(name)) {
                socket.emit('setName', prevName)
                return
            }
            players[socket.id] = name
            for (const info of Object.values(teams)) {
                const i = info.players.indexOf(prevName)
                if (i > -1)
                    info.players[i] = name
            }

            io.emit('setTeams', teams)
            io.emit('setPlayers', Object.values(players))
        })

        //when player changes teams (player: name if host is moving them)
        socket.on('changeTeam', (team, player) => {
            if (player) {
                if (getSocketId(player) === null) return //player left or changed name
                io.to(getSocketId(player)).emit('setTeam', team)
            }
            const name = player ?? players[socket.id]
            removeFromTeams(name)

            if (Object.keys(teams).includes(team)) {
                //existing team
                teams[team].players.push(name)
            } else {
                //new team
                teams[team] = {points: 0, players: [name]}
            }
            io.emit('setTeams', teams)
        })

        //when host edits a team name
        socket.on('changeTeamName', (prevTeam, newTeam) => {
            for (const player of teams[prevTeam].players)
                io.to(getSocketId(player)).emit('setTeam', newTeam)
            teams[newTeam] = teams[prevTeam]
            delete teams[prevTeam]
            io.emit('setTeams', teams)
        })

        //when host removes a team
        socket.on('removeTeam', (team) => {
            for (const player of teams[team].players)
                io.to(getSocketId(player)).emit('setTeam', "Select team...")
            delete teams[team]
            io.emit('setTeams', teams)
        })

        //when host changes the score of a team
        socket.on('setScore', (points, team) => {
            if (Object.hasOwn(teams, team))
                teams[team].points = points
            io.emit('setTeams', teams)
        })

        //when host marks the next player in queue as correct/incorrect
        socket.on('playerGuess', (player, correct) => {
            io.emit('playerGuessed', player, correct)
        })

        //when host clicks into a clue
        socket.on('playClue', (clue) => {
            if (!cluesPlayed.includes(clue)) {
                cluesPlayed.push(clue)
                io.emit('setClues', cluesPlayed)
            }
            io.emit('cluePlayed', clue)
        })

        //when host enters the player and wager for a daily double (player empty if none picked)
        socket.on('setWager', (player, points) => {
            io.emit('wagerSet', player, points)
        })

        //when host clicks on solution to return to board
        socket.on('returnToBoard', () => {
            io.emit('returnedToBoard')
        })

        //when resets entire game
        socket.on('resetGame', () => {
            for (const info of Object.values(teams))
                info.points = 0
            cluesPlayed.length = 0

            io.emit('setTeams', teams)
            io.emit('setClues', cluesPlayed)
            io.emit('cluePlayed', -1)
        })

        //when host picks a different game .json
        socket.on('changeGame', (file) => {
            gameFile = file
            for (const info of Object.values(teams))
                info.points = 0
            cluesPlayed.length = 0

            io.emit('setTeams', teams)
            io.emit('gameChanged')
        })

        //when host uploads their own game .json, responds with {file} or {error}
        socket.on('uploadGame', (name, text, respond) => {
            const error = checkGame(text)
            if (error) {
                respond({error})
                return
            }
            //only safe characters in file name
            const file = (String(name).replace(/\.json$/i, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 50) || 'game') + '.json'
            try {
                //wx: fails if file already exists
                require('fs').writeFileSync(__dirname + '/games/' + file, text, {flag: 'wx'})
                respond({file})
            } catch (err) {
                respond({error: err.code === 'EEXIST' ? file + ' already exists, rename your file and try again' : 'Could not save game'})
            }
        })

        //when player successfully buzzes in, only one per team
        socket.on('buzz', () => {
            const name = players[socket.id]
            const team = Object.keys(teams).find(team => teams[team].players.includes(name))
            if (team !== undefined) {
                if (teamsBuzzed.includes(team)) return //teammate was faster
                teamsBuzzed.push(team)
                for (const player of teams[team].players)
                    io.to(getSocketId(player)).emit('setBuzzer', false)
            }
            io.emit('buzzed', name)
        })

        //when host sets buzzers active/deactive (keepClue: true if timer ran out, don't show solution; time: countdown seconds, 0 for no limit)
        socket.on('setBuzzers', (active, keepClue, time) => {
            if (active)
                teamsBuzzed.length = 0
            io.emit('setBuzzer', active, keepClue, time)
        })

        //when any user disconnects
        socket.on('disconnect', () => {
            //remove player
            if (Object.hasOwn(players, socket.id)) {
                removeFromTeams(players[socket.id])
                delete players[socket.id]
                numPlayers--
            }
            //remove host
            const i = hosts.indexOf(socket.id)
            if (i > -1)
                hosts.splice(i, 1)
            io.emit('setTeams', teams)
            io.emit('setPlayers', Object.values(players))
        })

        //-------------------- helper functions --------------------
        //returns id of player name
        function getSocketId(name) {
            for (const id of Object.keys(players)) {
                if (players[id] === name)
                    return id
            }
            return null
        }

        //returns what is wrong with the text of a game .json, or null if it's good
        function checkGame(text) {
            const isText = (value) => ['string', 'number'].includes(typeof value)
            let categories
            try {
                categories = JSON.parse(text).game.single
            } catch (err) {
                return err instanceof SyntaxError ? 'Not a valid .json file: ' + err.message : 'Missing "game"'
            }
            if (!Array.isArray(categories) || categories.length === 0)
                return 'Missing "single" list of categories'
            for (let i = 0; i < categories.length; i++) {
                const category = categories[i]
                if (!isText(category?.category))
                    return `Category ${i+1} is missing "category" name`
                if (!Array.isArray(category.clues) || category.clues.length === 0)
                    return `Category ${i+1} is missing "clues"`
                for (let j = 0; j < category.clues.length; j++) {
                    const clue = category.clues[j]
                    for (const key of ['value', 'clue', 'solution'])
                        if (!isText(clue?.[key]))
                            return `Category ${i+1}, clue ${j+1} is missing "${key}"`
                    if (isNaN(parseFloat(clue.value)))
                        return `Category ${i+1}, clue ${j+1} "value" must be a number`
                    if (clue.dailyDouble !== undefined && typeof clue.dailyDouble !== 'boolean')
                        return `Category ${i+1}, clue ${j+1} "dailyDouble" must be true or false`
                    if (clue.context !== undefined && !isText(clue.context))
                        return `Category ${i+1}, clue ${j+1} has a bad "context"`
                }
            }
            return null
        }

        //removes name from all teams
        function removeFromTeams(name) {
            for (const info of Object.values(teams)) {
                const i = info.players.indexOf(name)
                if (i > -1)
                    info.players.splice(i, 1)
            }
        }
    })
}