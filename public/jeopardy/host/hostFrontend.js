//frontend for host view

//html elements
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const pointsInput = document.getElementById('points-input')
const teamInput = document.getElementById('team-input')
const removeButton = document.getElementById('remove-button')
const gameSelect = document.getElementById('game-select')
const gameUpload = document.getElementById('game-upload')
const wagerPlayer = document.getElementById('wager-player')
const wagerInput = document.getElementById('wager-input')
const wagerButton = document.getElementById('wager-button')
const timeInput = document.getElementById('time-input')
const movePlayer = document.getElementById('move-player')
const moveTeam = document.getElementById('move-team')
const moveTeamInput = document.getElementById('move-team-input')

const socket = io('/jeopardy')
socket.on('connect', () => {
    socket.emit('joinGame', 'host')
})
let loadedGame = null //game file already loaded, if any

//get game data from json
async function loadGame(gameFile, gameFiles) {
    const response = await fetch("/jeopardy/games/" + gameFile)
    const data = await response.json()
    startGame(data["game"]["single"], gameFile, gameFiles)
}

//run game, everything that needs gameData 
function startGame(gameData, gameFile, gameFiles) {
    //all game items
    let mouseX = 0, mouseY = 0
    const board = new Board(gameData)
    const solutions = new TilesDisplay(gameData)
    const scoreboard = new Scoreboard()
    const buzzerQueue = new BuzzerQueue()
    const exitButton = new Tile("Exit game", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const resetButton = new Tile("Reset game", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    let buzzerTime = 10 //seconds buzzers stay active before timing out, 0 for no limit
    let buzzerTimer = null
    let players = [] //names of all players in game, even if not on a team
    let teams = [] //names of all teams
    let wager = null //points wagered on current daily double, null if not a daily double
    const buzzerStatus = new Tile("Buzzers off", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const gameButton = new Tile(gameFile.replace(".json", "").replaceAll("_", " "), {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const moveButton = new Tile("Move player", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const contexts = new TilesDisplay(gameData, {type: "context", defaultStr: "-  Context  -"})

    //recalled everytime window is resized
    function resize() {
        canvas.style.width = innerWidth + "px"
        canvas.style.height = innerHeight + "px"

        canvas.width = innerWidth * devicePixelRatio
        canvas.height = innerHeight * devicePixelRatio

        //resize game items
        const w = canvas.width
        const h = canvas.height
        //assume desktop
        board.resize(w*0.05, h*0.05, w*0.6, h*0.7)
        scoreboard.resize(w*0.05, h*0.8, w*0.6, h*0.15)
        contexts.resize(w*0.68, h*0.05, w*0.15, h*0.17)
        buzzerQueue.resize(w*0.68, h*0.25, w*0.15, h*0.5)
        solutions.resize(w*0.68, h*0.78, w*0.15, h*0.17)
        exitButton.resize(w*0.86, h*0.05, w*0.07, h*0.1)
        resetButton.resize(w*0.86, h*0.17, w*0.07, h*0.1)
        gameButton.resize(w*0.86, h*0.29, w*0.07, h*0.1)
        buzzerStatus.resize(w*0.86, h*0.41, w*0.07, h*0.1)
        moveButton.resize(w*0.86, h*0.53, w*0.07, h*0.1)
    }
    resize()

    //called every frame, draws!
    function animate(currentTime) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)

        //hover game items (mouse)
        board.hover(mouseX, mouseY)
        solutions.hover(mouseX, mouseY)
        buzzerQueue.hover(mouseX, mouseY)
        exitButton.hover(mouseX, mouseY)
        resetButton.hover(mouseX, mouseY)
        gameButton.hover(mouseX, mouseY)
        buzzerStatus.hover(mouseX, mouseY)
        moveButton.hover(mouseX, mouseY)
        scoreboard.hover(mouseX, mouseY)

        //draw game items
        board.draw(ctx)
        solutions.draw(ctx)
        scoreboard.draw(ctx)
        buzzerQueue.draw(ctx)
        exitButton.draw(ctx)
        resetButton.draw(ctx)
        gameButton.draw(ctx)
        buzzerStatus.draw(ctx)
        moveButton.draw(ctx)
        contexts.draw(ctx)

        requestAnimationFrame(animate)
    }
    animate()

    //------------------------------ SOCKET CALLS -----------------------------

    socket.on('buzzed', (name) => {
        buzzerQueue.push(name, scoreboard.addScore(0, name).team) //adding 0 just gets team
    })

    socket.on('setTeams', (newTeams) => {
        teams = Object.keys(newTeams)
        scoreboard.setTeams(newTeams)
    })

    socket.on('setPlayers', (newPlayers) => {
        players = newPlayers
    })

    socket.on('setClues', (playedClues) => {
        board.setClues(playedClues)
    })

    socket.on('cluePlayed', (clue) => {
        board.displayClue(clue)
        solutions.setCurrentIndex(clue)
        buzzerQueue.clear()
        wager = null
    })

    //daily double wager entered by host
    socket.on('wagerSet', (player, points) => {
        board.displayDailyDoubleClue()
        if (player) {
            wager = points
            buzzerQueue.push(player, scoreboard.addScore(0, player).team)
        }
    })

    socket.on('setBuzzer', (active, keepClue) => {
        clearInterval(buzzerTimer)
        if (active) {
            //count down each second, turn buzzers off at zero (no countdown if buzzerTime is 0)
            let secondsLeft = buzzerTime
            buzzerStatus.setContent(secondsLeft > 0 ? secondsLeft : "Buzzers on")
            if (secondsLeft > 0) buzzerTimer = setInterval(() => {
                secondsLeft--
                if (secondsLeft > 0)
                    buzzerStatus.setContent(secondsLeft)
                else {
                    clearInterval(buzzerTimer)
                    socket.emit('setBuzzers', false, true)
                }
            }, 1000)
        } else {
            buzzerStatus.setContent("Buzzers off")
        }
        buzzerStatus.setBackColor(active ? COLORS.GREEN : COLORS.GRAY)
        if (!active && !keepClue) {
            board.displaySolution()
            solutions.setCurrentIndex(-1)
            contexts.setCurrentIndex(board.currentClue)
        }
    })

    socket.on('returnedToBoard', () => {
        board.returnToBoard()
        contexts.setCurrentIndex(-1)
    })

    socket.on('playerGuessed', (player, correct) => {
        if (!correct && player === buzzerQueue.peek())
            buzzerQueue.pop()
        if (correct)
            wager = 0 //already scored
    })

    //------------------------------ EVENT LISTENERS -----------------------------

    addEventListener("resize", resize)

    canvas.addEventListener("pointerdown", (event) => {
        const x = event.offsetX * devicePixelRatio
        const y = event.offsetY * devicePixelRatio

        //click game items
        let {clicked: boardClicked, index} = board.click(x, y)
        const {clicked: queueClicked, correct, player} = buzzerQueue.click(x, y)
        solutions.click(x, y)
        const exitClicked = exitButton.click(x, y)
        const resetClicked = resetButton.click(x, y)
        const gameClicked = gameButton.click(x, y)
        const statusClicked = buzzerStatus.click(x, y)
        const moveClicked = moveButton.click(x, y)
        const {clicked: scoreClicked, dim, value} = scoreboard.click(x, y)

        //handle clicks...
        if (boardClicked) {
            if (index > -1) {
                socket.emit('playClue', index)
            } else if (index === -3) {
                socket.emit('setBuzzers', true, false, buzzerTime)
            } else if (index === -2) {
                socket.emit('setBuzzers', false)
            } else if (index === -1) {
                socket.emit('returnToBoard')
            }
        }
        if (queueClicked) {
            const points = wager ?? board.getValue()
            if (correct) {
                const {score, team} = scoreboard.addScore(points, player)
                socket.emit('setScore', score, team)
            } else {
                const {score, team} = scoreboard.addScore(-points, player)
                socket.emit('setScore', score, team)
            }
            socket.emit('playerGuess', player, correct)
            if (correct || wager !== null) { //answered, or daily double where only one player answers
                socket.emit('setBuzzers', false)
                wager = 0 //already scored
            }
        }

        if (exitClicked) {
            location.href = "/jeopardy"
        }
        if (resetClicked && confirm("Are you sure you want to reset game?")) {
            socket.emit('resetGame')
        }

        unprompt()
        if (scoreClicked === "team") {
            promptTeam(dim, value)
        } else if (scoreClicked === "score") {
            promptScore(dim, value)
        } else if (gameClicked) {
            promptGame()
        } else if (statusClicked) {
            promptTime()
        } else if (moveClicked) {
            promptMovePlayer()
        } else if (boardClicked && board.awaitingWager) {
            promptWager()
        }
    })

    canvas.addEventListener("pointermove", (event) => {
        if (event.pointerType === "mouse") {
            mouseX = event.offsetX * devicePixelRatio
            mouseY = event.offsetY * devicePixelRatio
        }
    })

    //------------------------------ INPUT/SELECT FUNCTIONS -----------------------------

    function resizeHTML(element, x, y, w, h) {
        element.style.left = x / devicePixelRatio + "px"
        element.style.top = y / devicePixelRatio + "px"
        element.style.width = w / devicePixelRatio + "px"
        element.style.height = h / devicePixelRatio + "px"
    }

    //points input event listener function
    function onPointsKeydown(event) {
        if (event.key === "Enter") {
            const points = pointsInput.valueAsNumber
            if (!isNaN(points)) {
                const team = scoreboard.setScore(points)
                socket.emit('setScore', points, team)
            }
            unprompt()
        }
    }

    //team input event listener function
    function onTeamKeydown(event) {
        if (event.key === "Enter") {
            const name = teamInput.value
            const prevName = scoreboard.setTeamName(name)
            socket.emit("changeTeamName", prevName, name)
            unprompt()
        }
    }

    //team input event listener function
    function onRemoveClick() {
        const name = scoreboard.removeTeam()
        socket.emit("removeTeam", name)
        unprompt()
    }

    //game select event listener function
    function onGameChange() {
        const file = gameSelect.value
        if (file === "upload") {
            gameUpload.click()
            unprompt()
            return
        }
        if (file === "template") {
            const link = document.createElement("a")
            link.href = "/jeopardy/games/sample_game.json"
            link.download = "game_template.json"
            link.click()
            unprompt()
            return
        }
        gameButton.setContent(file.replace(".json", "").replaceAll("_", " "))
        socket.emit('changeGame', file)
        unprompt()
    }

    //game upload event listener function, switches to the uploaded game
    async function onGameUpload() {
        const file = gameUpload.files[0]
        if (!file) return
        if (file.size > 500000) {
            alert("Couldn't upload game: file is too big")
        } else {
            socket.emit('uploadGame', file.name, await file.text(), ({file: gameFile, error}) => {
                if (error)
                    alert("Couldn't upload game: " + error)
                else
                    socket.emit('changeGame', gameFile)
            })
        }
        gameUpload.value = "" //so same file can be picked again
    }
    gameUpload.addEventListener("change", onGameUpload)

    //time input event listener function
    function onTimeKeydown(event) {
        if (event.key === "Enter") {
            const time = timeInput.valueAsNumber
            if (!isNaN(time) && time >= 0)
                buzzerTime = Math.floor(time)
            unprompt()
        }
    }

    //move player select event listener function, team is picked next
    function onMovePlayerChange() {
        movePlayer.style.display = "none"
        movePlayer.removeEventListener("change", onMovePlayerChange)
        promptMoveTeam()
    }

    //move team select event listener function
    function onMoveTeamChange() {
        const team = moveTeam.value
        unprompt()
        if (team === "new-team") {
            //detect input for new team
            moveTeamInput.value = ""
            moveTeamInput.style.display = "block"
            const [x, y, w, h] = moveButton.getDimensions()
            resizeHTML(moveTeamInput, x, y, w, h)

            setTimeout(() => moveTeamInput.focus(), 0)
            moveTeamInput.addEventListener("keydown", onMoveTeamKeydown)
        } else {
            socket.emit('changeTeam', team, movePlayer.value)
        }
    }

    //new team input event listener function
    function onMoveTeamKeydown(event) {
        if (event.key === "Enter") {
            const team = moveTeamInput.value.trim()
            if (team.length !== 0)
                socket.emit('changeTeam', team, movePlayer.value)
            unprompt()
        }
    }

    //highest wager allowed for selected player, based on their team's score (if any)
    function getMaxWager() {
        return Math.max(scoreboard.addScore(0, wagerPlayer.value).score, 1000) //adding 0 just gets score
    }

    //wager player select event listener function
    function onWagerPlayerChange() {
        wagerInput.placeholder = "Wager (max " + getMaxWager() + ")"
        wagerInput.focus()
    }

    //wager input event listener function
    function onWagerKeydown(event) {
        if (event.key === "Enter")
            onWagerClick()
    }

    //wager button event listener function
    function onWagerClick() {
        const player = wagerPlayer.value
        const points = wagerInput.valueAsNumber
        //wager only matters if a player is picked
        if (player && (!Number.isInteger(points) || points < 0 || points > getMaxWager())) {
            alert("Wager must be a whole number from 0 to " + getMaxWager())
            return
        }
        socket.emit('setWager', player, points)
        unprompt()
    }

    //activates the daily double html elements, along bottom of the board
    function promptWager() {
        //repopulate wagerPlayer
        wagerPlayer.innerHTML = ''
        const placeholder = document.createElement("option")
        placeholder.value = ""
        placeholder.textContent = "No player"
        wagerPlayer.appendChild(placeholder)
        for (const player of players) {
            const option = document.createElement('option')
            option.value = player
            option.textContent = player
            wagerPlayer.appendChild(option)
        }
        wagerInput.value = ""
        wagerInput.placeholder = "Wager"

        const [x, y, w, h] = board.getDimensions()
        wagerPlayer.style.display = "block"
        wagerInput.style.display = "block"
        wagerButton.style.display = "block"
        resizeHTML(wagerPlayer, x+w*0.15, y+h*0.8, w*0.25, h*0.1)
        resizeHTML(wagerInput, x+w*0.42, y+h*0.8, w*0.25, h*0.1)
        resizeHTML(wagerButton, x+w*0.7, y+h*0.8, w*0.15, h*0.1)

        wagerPlayer.addEventListener("change", onWagerPlayerChange)
        wagerInput.addEventListener("keydown", onWagerKeydown)
        wagerButton.addEventListener("click", onWagerClick)
    }

    //activates the time input html element with dimensions and current buzzer time
    function promptTime() {
        timeInput.style.display = "block"
        const [x, y, w, h] = buzzerStatus.getDimensions()
        resizeHTML(timeInput, x, y, w, h)
        timeInput.value = buzzerTime

        setTimeout(() => timeInput.focus(), 0)
        timeInput.addEventListener("keydown", onTimeKeydown)
    }

    //activates the move player select html element
    function promptMovePlayer() {
        //repopulate movePlayer
        movePlayer.innerHTML = ''
        const placeholder = document.createElement("option")
        placeholder.value = ""
        placeholder.textContent = "Select player..."
        placeholder.disabled = true
        placeholder.selected = true
        movePlayer.appendChild(placeholder)
        for (const player of players) {
            const option = document.createElement('option')
            option.value = player
            option.textContent = player
            movePlayer.appendChild(option)
        }

        movePlayer.style.display = "block"
        const [x, y, w, h] = moveButton.getDimensions()
        resizeHTML(movePlayer, x, y, w, h)

        setTimeout(() => movePlayer.focus(), 0)
        movePlayer.addEventListener("change", onMovePlayerChange)
    }

    //activates the move team select html element
    function promptMoveTeam() {
        //repopulate moveTeam
        moveTeam.innerHTML = ''
        const placeholder = document.createElement("option")
        placeholder.value = ""
        placeholder.textContent = "Select team..."
        placeholder.disabled = true
        placeholder.selected = true
        moveTeam.appendChild(placeholder)
        for (const team of teams) {
            const option = document.createElement('option')
            option.value = team
            option.textContent = team
            moveTeam.appendChild(option)
        }
        const newTeam = document.createElement('option')
        newTeam.value = 'new-team'
        newTeam.textContent = 'New team...'
        moveTeam.appendChild(newTeam)

        moveTeam.style.display = "block"
        const [x, y, w, h] = moveButton.getDimensions()
        resizeHTML(moveTeam, x, y, w, h)

        setTimeout(() => moveTeam.focus(), 0)
        moveTeam.addEventListener("change", onMoveTeamChange)
    }

    //activates the points input html element with dimensions and current score
    function promptScore(dim, score) {
        pointsInput.style.display = "block"
        const [x, y, w, h] = dim
        resizeHTML(pointsInput, x, y, w*0.95, h)
        pointsInput.value = score

        setTimeout(() => pointsInput.focus(), 0)
        pointsInput.addEventListener("keydown", onPointsKeydown)
    }

    //activates the team div html element with dimensions and current name
    function promptTeam(dim, name) {
        teamInput.style.display = "block"
        removeButton.style.display = "block"
        const [x, y, w, h] = dim
        resizeHTML(teamInput, x, y, w*0.7, h)
        resizeHTML(removeButton, x+w*0.75, y, Math.max(w*0.25, 130), h)

        teamInput.value = name

        setTimeout(() => teamInput.focus(), 0)
        teamInput.addEventListener("keydown", onTeamKeydown)
        removeButton.addEventListener("click", onRemoveClick)

    }

    //activates the game select html element
    function promptGame() {
        //repopulate gameSelect
        gameSelect.innerHTML = ''
        const placeholder = document.createElement("option")
        placeholder.value = ""
        placeholder.textContent = "Select game..."
        placeholder.disabled = true
        placeholder.selected = true
        gameSelect.appendChild(placeholder)
        for (const file of gameFiles) {
            const option = document.createElement('option')
            option.value = file
            option.textContent = file
            gameSelect.appendChild(option)
        }
        for (const [value, text] of [["upload", "Upload game..."], ["template", "Download template"]]) {
            const option = document.createElement('option')
            option.value = value
            option.textContent = text
            gameSelect.appendChild(option)
        }

        gameSelect.style.display = "block"
        const [x, y, w, h] = gameButton.getDimensions()
        resizeHTML(gameSelect, x, y, w, h)

        setTimeout(() => gameSelect.focus(), 0)
        gameSelect.addEventListener("change", onGameChange)
    }

    //hide all input/select, remove event listeners
    function unprompt() {
        pointsInput.style.display = "none"
        pointsInput.removeEventListener("keydown", onPointsKeydown)

        teamInput.style.display = "none"
        removeButton.style.display = "none"
        teamInput.removeEventListener("keydown", onTeamKeydown)
        removeButton.removeEventListener("click", onRemoveClick)

        gameSelect.style.display = "none"
        gameSelect.removeEventListener("change", onGameChange)

        wagerPlayer.style.display = "none"
        wagerInput.style.display = "none"
        wagerButton.style.display = "none"
        wagerPlayer.removeEventListener("change", onWagerPlayerChange)
        wagerInput.removeEventListener("keydown", onWagerKeydown)
        wagerButton.removeEventListener("click", onWagerClick)

        timeInput.style.display = "none"
        timeInput.removeEventListener("keydown", onTimeKeydown)

        movePlayer.style.display = "none"
        moveTeam.style.display = "none"
        moveTeamInput.style.display = "none"
        movePlayer.removeEventListener("change", onMovePlayerChange)
        moveTeam.removeEventListener("change", onMoveTeamChange)
        moveTeamInput.removeEventListener("keydown", onMoveTeamKeydown)
    }

    //ready for teams/clues now that listeners are set up
    socket.emit('gameLoaded')
}

socket.on('setGame', (gameFile, gameFiles) => {
    if (loadedGame === null) {
        loadedGame = gameFile
        loadGame(gameFile, gameFiles)
    } else if (loadedGame !== gameFile) {
        location.reload() //game changed while disconnected
    } else {
        socket.emit('gameLoaded') //reconnected, just get teams/clues again
    }
})

socket.on('gameChanged', () => {
    location.reload()
})