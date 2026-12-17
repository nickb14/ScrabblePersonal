//frontend for display view

//html elements
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')

const socket = io('/jeopardy')
socket.on('connect', () => {
    socket.emit('joinGame', 'display')
})
let loadedGame = null //game file already loaded, if any

//get game data from json
async function loadGame(gameFile) {
    const response = await fetch("/jeopardy/games/" + gameFile)
    const data = await response.json()
    startGame(data["game"]["single"])
}

//run game, everything that needs gameData 
function startGame(gameData) {
    //all game items
    let mouseX = 0, mouseY = 0
    const board = new Board(gameData)
    const scoreboard = new Scoreboard()
    const buzzerQueue = new BuzzerQueue({displayButtons: false})
    const exitButton = new Tile("Exit game", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const contexts = new TilesDisplay(gameData, {type: "context", defaultStr: "-  Context  -"})
    let buzzerTimer = null
    const buzzerStatus = new Tile("Buzzers off", {textColor: COLORS.BLACK, lineLength: 1, backColor: COLORS.GRAY})
    const qrCode = new Image() //links to player page
    qrCode.src = "/jeopardy/display/join-qr-code.jpg"
    let qrX = 0, qrY = 0, qrSize = 0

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
        exitButton.resize(w*0.86, h*0.05, w*0.07, h*0.1)
        buzzerStatus.resize(w*0.86, h*0.25, w*0.07, h*0.1)
        qrSize = Math.min(w*0.25, h*0.2)
        qrX = w*0.95 - qrSize
        qrY = h*0.95 - qrSize
    }
    resize()

    //called every frame, draws!
    function animate(currentTime) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)

        //hover game items (mouse)
        exitButton.hover(mouseX, mouseY)

        //draw game items
        board.draw(ctx)
        scoreboard.draw(ctx)
        buzzerQueue.draw(ctx)
        exitButton.draw(ctx)
        buzzerStatus.draw(ctx)
        contexts.draw(ctx)
        if (qrCode.naturalWidth > 0) ctx.drawImage(qrCode, qrX, qrY, qrSize, qrSize)

        requestAnimationFrame(animate)
    }
    animate()

    //------------------------------ SOCKET CALLS -----------------------------

    socket.on('buzzed', (name) => {
        buzzerQueue.push(name, scoreboard.addScore(0, name).team) //adding 0 just gets team
    })

    socket.on('setTeams', (teams) => {
        scoreboard.setTeams(teams)
    })

    socket.on('setClues', (playedClues) => {
        board.setClues(playedClues)
    })

    socket.on('cluePlayed', (clue) => {
        board.displayClue(clue)
        buzzerQueue.clear()
    })

    //daily double wager entered by host
    socket.on('wagerSet', (player) => {
        board.displayDailyDoubleClue()
        if (player)
            buzzerQueue.push(player, scoreboard.addScore(0, player).team)
    })

    socket.on('setBuzzer', (active, keepClue, time) => {
        clearInterval(buzzerTimer)
        if (active) {
            //count down each second (host turns buzzers off at zero), no countdown if time is 0
            let secondsLeft = time
            buzzerStatus.setContent(secondsLeft > 0 ? secondsLeft : "Buzzers on")
            if (secondsLeft > 0) buzzerTimer = setInterval(() => {
                if (secondsLeft > 1) {
                    secondsLeft--
                    buzzerStatus.setContent(secondsLeft)
                }
            }, 1000)
        } else {
            buzzerStatus.setContent("Buzzers off")
        }
        buzzerStatus.setBackColor(active ? COLORS.GREEN : COLORS.GRAY)
        if (!active && !keepClue) {
            board.displaySolution()
            contexts.setCurrentIndex(board.currentClue)
        }
    })

    socket.on('returnedToBoard', () => {
        board.returnToBoard()
        contexts.setCurrentIndex(-1)
    })

    socket.on('playerGuessed', (player, correct) => {
        if (!correct)
            buzzerQueue.pop()
    })

    //------------------------------ EVENT LISTENERS -----------------------------

    addEventListener("resize", resize)

    canvas.addEventListener("pointerdown", (event) => {
        const x = event.offsetX * devicePixelRatio
        const y = event.offsetY * devicePixelRatio

        //click game items
        if (exitButton.click(x, y)) {
            location.href = "/jeopardy"
        }
    })

    canvas.addEventListener("pointermove", (event) => {
        if (event.pointerType === "mouse") {
            mouseX = event.offsetX * devicePixelRatio
            mouseY = event.offsetY * devicePixelRatio
        }
    })

    //ready for teams/clues now that listeners are set up
    socket.emit('gameLoaded')
}

socket.on('setGame', (gameFile) => {
    if (loadedGame === null) {
        loadedGame = gameFile
        loadGame(gameFile)
    } else if (loadedGame !== gameFile) {
        location.reload() //game changed while disconnected
    } else {
        socket.emit('gameLoaded') //reconnected, just get teams/clues again
    }
})

socket.on('gameChanged', () => {
    location.reload()
})